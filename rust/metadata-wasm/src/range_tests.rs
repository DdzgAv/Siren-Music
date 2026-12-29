use super::*;
fn run(data: &[u8]) -> Option<Value> {
    parse(data.len(), &mut |pos, b| {
        b.copy_from_slice(&data[pos..pos + b.len()]);
        true
    })
}
#[test]
fn invalid() {
    for b in [
        b"RIFF".as_slice(),
        b"fLaC",
        b"ID3",
        b"RIFF\xff\xff\xff\xffWAVE",
        b"fLaC\x80\xff\xff\xff",
    ] {
        assert!(run(b).is_none());
    }
    assert!(parse(65536, &mut |_, _| false).is_none());
}
#[test]
fn xing() {
    let mut data = vec![0; 100000];
    data[..4].copy_from_slice(b"ID3\x04");
    data[10..14].copy_from_slice(&[255, 251, 84, 0]);
    data[46..50].copy_from_slice(b"Xing");
    data[53] = 3;
    data[54..58].copy_from_slice(&10001u32.to_be_bytes());
    let result = run(&data).unwrap();
    assert_eq!(result["duration"], 240.024);
    assert_eq!(result["bitrate"], 99990. * 8. / 240.024);
    assert_eq!(super::super::info(&data).unwrap().1, 99990. * 8. / 240.024);
}

#[test]
fn window_limits_and_cache() {
    let mut reads = 0;
    {
        let mut load = |_: usize, bytes: &mut [u8]| {
            reads += 1;
            bytes.fill(7);
            true
        };
        let mut reader = Reader {
            size: PAGE * 40,
            start: 0,
            left: 32,
            buf: vec![],
            load: &mut load,
        };
        assert!(reader.get(usize::MAX, 2).is_none());
        assert!(reader.get(0, PAGE + 1).is_none());
        for i in 0..32 {
            assert_eq!(reader.get(i * PAGE, 3), Some(&[7; 3][..]));
            assert_eq!(reader.get(i * PAGE + 4, 1), Some(&[7][..]));
        }
        assert!(reader.get(PAGE * 32, 1).is_none());
    }
    assert_eq!(reads, 32);
}

#[test]
fn skip_large_art_without_loading_it() {
    let mut bytes = vec![0; 1_000_000];
    fn synchsafe(n: usize) -> [u8; 4] {
        [21, 14, 7, 0].map(|s| ((n >> s) & 127) as u8)
    }
    let audio = 700000;
    bytes[..4].copy_from_slice(b"ID3\x04");
    bytes[6..10].copy_from_slice(&synchsafe(audio - 10));
    bytes[10..14].copy_from_slice(b"APIC");
    bytes[14..18].copy_from_slice(&synchsafe(audio - 20));
    bytes[20..34].copy_from_slice(b"\x03image/jpeg\0\x03\0");
    bytes[audio..audio + 4].copy_from_slice(&[255, 251, 84, 0]);
    bytes[audio + 36..audio + 40].copy_from_slice(b"Xing");
    bytes[audio + 43] = 3;
    bytes[audio + 44..audio + 48].copy_from_slice(&100u32.to_be_bytes());
    let mut total = 0;
    let result = parse(bytes.len(), &mut |pos, b| {
        assert!(!(PAGE..audio).contains(&pos));
        total += b.len();
        b.copy_from_slice(&bytes[pos..pos + b.len()]);
        true
    })
    .unwrap();
    assert_eq!(result["image"], json!([34, audio, "image/jpeg"]));
    assert!(total <= 3 * PAGE);
    bytes[10 + 9] = 1;
    assert!(run(&bytes).is_none());
}

#[test]
fn sparse_wave_skips_audio_and_bounds_chunks() {
    let header=b"RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x40\x1f\x00\x00\x80\x3e\x00\x00\x02\x00\x10\x00data\x00\x00\x00\x00";
    let size = 16000 * 240usize;
    let mut loads = 0;
    let meta = parse(size + 44, &mut |pos, b| {
        assert_eq!(pos, 0);
        loads += 1;
        b[..44].copy_from_slice(header);
        b[4..8].copy_from_slice(&((size + 36) as u32).to_le_bytes());
        b[40..44].copy_from_slice(&(size as u32).to_le_bytes());
        true
    })
    .unwrap();
    assert_eq!(loads, 1);
    assert_eq!(meta["duration"], 240.);
    assert_eq!(meta["bitrate"], 128000);
    assert!(run(header).is_none());
}
