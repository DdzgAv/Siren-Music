// 窗口未命中才向 Worker 请求字节。限制块数和解析次数，损坏标签不能触发无限读取。
use serde_json::{Value, json};
const PAGE: usize = 16384;
type Load<'a> = dyn FnMut(usize, &mut [u8]) -> bool + 'a;
struct Reader<'a> {
    size: usize,
    start: usize,
    left: usize,
    buf: Vec<u8>,
    load: &'a mut Load<'a>,
}
impl Reader<'_> {
    fn get(&mut self, pos: usize, n: usize) -> Option<&[u8]> {
        let end = pos.checked_add(n)?;
        if end > self.size || n > PAGE {
            return None;
        }
        if pos < self.start || end > self.start + self.buf.len() {
            self.left = self.left.checked_sub(1)?;
            self.buf.resize(PAGE.min(self.size - pos), 0);
            if !(self.load)(pos, &mut self.buf) {
                return None;
            }
            self.start = pos;
        }
        self.buf.get(pos - self.start..end - self.start)
    }
}
fn le(b: &[u8]) -> Option<usize> {
    Some(u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize)
}
fn be(b: &[u8]) -> Option<usize> {
    Some(u32::from_be_bytes(b.get(..4)?.try_into().ok()?) as usize)
}
fn sync(b: &[u8]) -> Option<usize> {
    b.get(..4)?
        .iter()
        .try_fold(0, |n, &v| (v < 128).then_some(n * 128 + v as usize))
}
fn text(b: &[u8]) -> Option<&str> {
    Some(std::str::from_utf8(b).ok()?.trim_end_matches('\0').trim())
}
fn cover(offset: usize, end: usize, mime: &str) -> Option<Value> {
    if offset >= end || !matches!(mime, "image/jpeg" | "image/png" | "image/webp") {
        return None;
    }
    Some(json!([offset, end, mime]))
}

fn wav(r: &mut Reader) -> Option<Value> {
    let h = r.get(0, 12)?;
    if &h[8..] != b"WAVE" {
        return None;
    }
    let limit = le(&h[4..])?.checked_add(8)?;
    if limit > r.size {
        return None;
    }
    let mut pos = 12;
    let mut meta = json!({});
    let mut bytes = 0;
    let mut speed = 0;
    for _ in 0..128 {
        if pos == limit {
            break;
        }
        let header = r.get(pos, 8)?;
        let n = le(&header[4..])?;
        pos += 8;
        let end = pos.checked_add(n)?;
        if end > limit {
            return None;
        }
        match &header[..4] {
            b"fmt " => {
                let b = r.get(pos, n)?;
                let fmt = b.get(..2)?;
                if fmt != [1, 0] && !(fmt == [254, 255] && b.get(24..26)? == [1, 0]) {
                    return None;
                }
                let hz = le(b.get(4..)?)?;
                speed = le(b.get(8..)?)?;
                let bits = u16::from_le_bytes(b.get(14..16)?.try_into().ok()?);
                if hz == 0 || bits == 0 {
                    return None;
                }
                meta["sampleRate"] = json!(hz);
                meta["bitsPerSample"] = json!(bits);
            }
            b"data" => bytes = n,
            b"LIST" => {
                let mut body = r.get(pos, n)?.strip_prefix(b"INFO")?;
                while !body.is_empty() {
                    let len = le(body.get(4..)?)?;
                    let key = match body.get(..4)? {
                        b"INAM" => Some("title"),
                        b"IART" => Some("artist"),
                        b"IPRD" => Some("album"),
                        _ => None,
                    };
                    let body_end = 8usize.checked_add(len)?;
                    if let Some(k) = key {
                        meta[k] = json!(text(body.get(8..body_end)?)?)
                    }
                    body = body.get(body_end + (len & 1)..)?;
                }
            }
            b"id3 " | b"ID3 " => return None,
            _ => {}
        }
        pos = end.checked_add(n & 1)?;
    }
    if pos != limit || speed == 0 || bytes == 0 {
        return None;
    }
    meta["duration"] = json!(bytes as f64 / speed as f64);
    meta["bitrate"] = json!(speed as u64 * 8);
    Some(meta)
}

fn flac(r: &mut Reader) -> Option<Value> {
    let mut pos = 4;
    let mut meta = json!({});
    let mut duration = 0.;
    for _ in 0..128 {
        let h = be(r.get(pos, 4)?)?;
        pos += 4;
        let n = h & 0xffffff;
        let end = pos.checked_add(n)?;
        if end > r.size {
            return None;
        }
        match (h >> 24) & 127 {
            0 => {
                let b = r.get(pos, n)?;
                let info = u64::from_be_bytes(b.get(10..18)?.try_into().ok()?);
                let rate = info >> 44;
                if rate == 0 {
                    return None;
                }
                duration = (info & 0xfffffffff) as f64 / rate as f64;
                meta["sampleRate"] = json!(rate);
                meta["bitsPerSample"] = json!(((info >> 36) & 31) + 1);
            }
            4 => {
                let b = r.get(pos, n)?;
                let b = b.get(4usize.checked_add(le(b)?)?..)?;
                let count = le(b)?;
                if count > 256 {
                    return None;
                }
                let mut rest = b.get(4..)?;
                for _ in 0..count {
                    let len = le(rest)?;
                    rest = rest.get(4..)?;
                    let (k, v) = text(rest.get(..len)?)?.split_once('=')?;
                    let key = k.to_ascii_lowercase();
                    if matches!(key.as_str(), "title" | "artist" | "album") {
                        if !meta[&key].is_null() {
                            return None;
                        }
                        meta[&key] = json!(v.trim())
                    }
                    rest = rest.get(len..)?;
                }
            }
            6 if meta["image"].is_null() => {
                let b = r.get(pos, n.min(1024))?;
                let m = 8usize.checked_add(be(b.get(4..)?)?)?;
                let mime = text(b.get(8..m)?)?;
                let p = m.checked_add(20)?.checked_add(be(b.get(m..)?)?)?;
                let length = be(b.get(p..)?)?;
                let offset = pos + p + 4;
                if offset.checked_add(length)? != end {
                    return None;
                }
                meta["image"] = cover(offset, end, mime)?
            }
            _ => {}
        }
        pos = end;
        if h >> 31 != 0 {
            if duration <= 0. || pos >= r.size {
                return None;
            }
            meta["duration"] = json!(duration);
            meta["bitrate"] = json!((r.size - pos) as f64 * 8. / duration);
            return Some(meta);
        }
    }
    None
}

fn mp3(r: &mut Reader) -> Option<Value> {
    let h = r.get(0, 10)?;
    if h[5] != 0 || !matches!(h[3], 3 | 4) {
        return None;
    }
    let v4 = h[3] == 4;
    let audio = 10 + sync(&h[6..])?;
    if audio >= r.size {
        return None;
    }
    let mut meta = json!({});
    let mut pos = 10;
    for _ in 0..128 {
        if pos == audio || r.get(pos, 1)?[0] == 0 {
            break;
        }
        let h = r.get(pos, 10)?;
        if h[8..] != [0, 0] {
            return None;
        }
        let n = if v4 { sync(&h[4..])? } else { be(&h[4..])? };
        pos += 10;
        let end = pos.checked_add(n)?;
        if end > audio || n == 0 {
            return None;
        }
        let id: &[u8; 4] = h[..4].try_into().ok()?;
        match id {
            b"TIT2" | b"TPE1" | b"TALB" => {
                let key = match id {
                    b"TIT2" => "title",
                    b"TPE1" => "artist",
                    _ => "album",
                };
                let b = r.get(pos, n)?;
                if !(b[0] == 3 || b[0] == 0 && b[1..].is_ascii()) || !meta[key].is_null() {
                    return None;
                }
                meta[key] = json!(text(&b[1..])?)
            }
            b"APIC" if meta["image"].is_null() => {
                let b = r.get(pos, n.min(1024))?;
                if !matches!(b[0], 0 | 3) {
                    return None;
                }
                let m = 1 + b[1..].iter().position(|&x| x == 0)?;
                let mime = text(&b[1..m])?;
                let desc = m + 2;
                let start = desc + b.get(desc..)?.iter().position(|&x| x == 0)? + 1;
                meta["image"] = cover(pos + start, end, mime)?
            }
            _ => {}
        }
        pos = end;
    }
    if pos < audio && r.get(pos, 1)?[0] != 0 {
        return None;
    }
    let size = r.size;
    if size >= 128 && r.get(size - 128, 3)? == b"TAG" {
        return None;
    }
    let frame = r.get(audio, 64)?;
    let (duration, bitrate, rate) = super::mpeg(frame, size - audio)?;
    meta["duration"] = json!(duration);
    meta["bitrate"] = json!(bitrate);
    meta["sampleRate"] = json!(rate);
    Some(meta)
}

fn parse(size: usize, load: &mut Load) -> Option<Value> {
    let mut r = Reader {
        size,
        start: 0,
        left: 32,
        buf: vec![],
        load,
    };
    match r.get(0, 4)? {
        b"RIFF" => wav(&mut r),
        b"fLaC" => flac(&mut r),
        b if b.starts_with(b"ID3") => mp3(&mut r),
        _ => None,
    }
}

#[cfg(all(feature = "ranges", target_arch = "wasm32"))]
#[unsafe(no_mangle)]
pub extern "C" fn parse_ranges(size: usize) -> usize {
    #[link(wasm_import_module = "env")]
    unsafe extern "C" {
        fn read_at(pos: usize, ptr: *mut u8, n: usize) -> i32;
    }
    // 同步导入只在本次调用内填充已分配切片，JS 不保存指针。
    let meta = parse(size, &mut |pos, buf| unsafe {
        read_at(pos, buf.as_mut_ptr(), buf.len()) == 1
    });
    super::OUTPUT.with_borrow_mut(|out| {
        *out = meta
            .and_then(|m| serde_json::to_vec(&m).ok())
            .unwrap_or_default();
        out.len()
    })
}
#[cfg(test)]
#[path = "range_tests.rs"]
mod tests;
