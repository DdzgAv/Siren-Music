#[cfg(any(test, all(feature = "ranges", target_arch = "wasm32")))]
mod ranges;
use lofty::{file::FileType, prelude::*, probe::Probe};
use serde_json::json;
use std::{cell::RefCell, io::Cursor};

// 仅压力测试构建放宽上限，默认继续逐文件回退。
const MAX: usize = if cfg!(feature = "stress") { 96 } else { 32 } * 1024 * 1024;

// Lofty 以 kbps 提供近似值，原版按实际音频字节计算 FLAC 码率。
fn flac(data: &[u8]) -> Option<(f64, f64)> {
    let mut rest = data.strip_prefix(b"fLaC")?;
    let mut duration = None;
    loop {
        let header = u32::from_be_bytes(rest.get(..4)?.try_into().ok()?);
        let end = 4 + (header & 0xffffff) as usize;
        let body = rest.get(4..end)?;
        if header >> 24 & 127 == 0 {
            let v = u64::from_be_bytes(body.get(10..18)?.try_into().ok()?);
            let rate = v >> 44;
            let total = v & 0xfffffffff;
            if rate == 0 || total == 0 {
                return None;
            }
            duration = Some(total as f64 / rate as f64);
        }
        rest = rest.get(end..)?;
        if header >> 31 != 0 {
            return Some((duration?, 8. * rest.len() as f64 / duration?));
        }
    }
}

// Xing 的平均码率需排除 ID3 标签，Info 保留 CBR 帧标称值。
fn info(data: &[u8]) -> Option<(f64, f64)> {
    let frame = if data.starts_with(b"ID3") {
        let size = data
            .get(6..10)?
            .iter()
            .try_fold(0usize, |n, &b| (b < 128).then_some(n * 128 + b as usize))?;
        data.get(10 + size..)?
    } else {
        data
    };
    let end = if data.len() >= 128 && data[data.len() - 128..].starts_with(b"TAG") {
        128
    } else {
        0
    };
    mpeg(frame, frame.len().checked_sub(end)?).map(|(duration, bitrate, _)| (duration, bitrate))
}

fn mpeg(frame: &[u8], size: usize) -> Option<(f64, f64, u32)> {
    let h = frame.get(..4)?;
    if h[0] != 255 || h[1] & 254 != 250 {
        return None;
    }
    let rate = *[44100, 48000, 32000].get(((h[2] >> 2) & 3) as usize)?;
    let kbps = *[
        0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
    ]
    .get((h[2] >> 4) as usize)?;
    let offset = 4 + if h[3] >> 6 == 3 { 17 } else { 32 };
    let header = frame.get(offset..)?;
    let vbr = header.starts_with(b"Xing");
    if !vbr && !header.starts_with(b"Info") {
        return None;
    }
    let tag = header.get(4..)?;
    let count = u32::from_be_bytes(tag.get(4..8)?.try_into().ok()?);
    if tag[3] & 1 == 0 || count == 0 || kbps == 0 {
        return None;
    }
    let duration = count as f64 * 1152. / rate as f64;
    let bitrate = if vbr {
        size as f64 * 8. / duration
    } else {
        kbps as f64 * 1000.
    };
    Some((duration, bitrate, rate))
}

fn decode(data: &[u8]) -> Option<Vec<u8>> {
    let probe = Probe::new(Cursor::new(data)).guess_file_type().ok()?;
    let kind = probe.file_type()?;
    if !matches!(kind, FileType::Wav | FileType::Mpeg | FileType::Flac) {
        return None;
    }
    let file = probe.read().ok()?;
    let props = file.properties();
    let (duration, bitrate) = match kind {
        FileType::Flac => flac(data)?,
        FileType::Mpeg => info(data).unwrap_or((
            props.duration().as_secs_f64(),
            props.audio_bitrate()? as f64 * 1000.,
        )),
        FileType::Wav => {
            let rate = props.sample_rate()?;
            let bits = props.bit_depth()?;
            let channels = props.channels()?;
            (
                props.duration().as_secs_f64(),
                rate as f64 * bits as f64 * channels as f64,
            )
        }
        _ => return None,
    };
    if duration <= 0. || bitrate <= 0. {
        return None;
    }
    let tag = file.primary_tag().or_else(|| file.first_tag());
    let picture = file.tags().iter().flat_map(|t| t.pictures()).next();
    let fields = json!({
    "title":tag.and_then(|t|t.title()),
    "artist":tag.and_then(|t|t.artist()),
    "album":tag.and_then(|t|t.album()),
    "sampleRate":props.sample_rate()?,
    "bitsPerSample":props.bit_depth(),
    "duration":duration,"bitrate":bitrate,
    "mime":picture.and_then(|p|p.mime_type()).map(|m|m.as_str())
    });
    let mut bytes = serde_json::to_vec(&fields).ok()?;
    bytes.push(0);
    if let Some(pic) = picture {
        bytes.extend_from_slice(pic.data())
    }
    Some(bytes)
}

// 每个 Worker 独占一个实例。输入、输出由 Rust 持有，JS 在下次调用前复制结果。
thread_local! {
 static INPUT: RefCell<Vec<u8>>=const {RefCell::new(Vec::new())};
 static OUTPUT: RefCell<Vec<u8>>=const {RefCell::new(Vec::new())};
}
#[unsafe(no_mangle)]
pub extern "C" fn reserve(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|buf| {
        buf.clear();
        if len == 0 || len > MAX {
            return std::ptr::null_mut();
        }
        buf.resize(len, 0);
        buf.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn parse() -> usize {
    OUTPUT.with_borrow_mut(|out| {
        *out = INPUT.with_borrow(|data| decode(data)).unwrap_or_default();
        out.len()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn output() -> *const u8 {
    OUTPUT.with_borrow(|out| out.as_ptr())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid() {
        for data in [b"".as_slice(), b"RIFF", b"ID3", b"fLaC", b"invalid"] {
            assert!(decode(data).is_none())
        }
    }
    #[test]
    fn bounds() {
        assert!(reserve(MAX + 1).is_null());
        assert_eq!(parse(), 0);
        assert!(flac(b"fLaC\x80\xff\xff\xff").is_none());
        assert!(info(b"ID3\x04\x00\x00\xff\xff\xff\xff").is_none());
    }
    #[test]
    fn pcm() {
        let mut wav=b"RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x40\x1f\x00\x00\x80\x3e\x00\x00\x02\x00\x10\x00data\x80\x3e\x00\x00".to_vec();
        wav.resize(16044, 0);
        wav[4..8].copy_from_slice(&16036u32.to_le_bytes());
        let result = decode(&wav).unwrap();
        let meta: serde_json::Value = serde_json::from_slice(&result[..result.len() - 1]).unwrap();
        assert_eq!(meta["sampleRate"], 8000);
        assert_eq!(meta["duration"], 1.);
    }
}
