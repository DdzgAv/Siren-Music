"""本机 HTDemucs。安装阶段下载固定权重，分离阶段完全离线。"""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

import soundfile as sf
import torch
from demucs.apply import apply_model
from demucs.states import load_model
from torchaudio.functional import resample

MODEL = Path(__file__).resolve().parents[2] / '.run' / 'demucs' / 'htdemucs.th'
URL = 'https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th'
DIGEST = '8726e21a993978c7ba086d3872e7608d7d5bfca646ca4aca459ffda844faa8b4'
RATES = (8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000, 176400, 192000)


def model_for_cpu(prepare=False):
    data = MODEL.read_bytes() if MODEL.is_file() else b''
    if sha256(data).hexdigest() != DIGEST:
        if not prepare:
            raise SystemExit(3)
        print('正在下载 HTDemucs 模型…', flush=True)
        with urlopen(URL, timeout=120) as response:
            data = response.read()
        if sha256(data).hexdigest() != DIGEST:
            raise SystemExit('模型校验失败，请重新安装')
        MODEL.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=MODEL.parent, delete=False) as temp:
            temp.write(data)
        Path(temp.name).replace(MODEL)
    # 官方检查点内含模型类。只反序列化通过固定摘要校验的同一份字节。
    package = torch.load(BytesIO(data), map_location='cpu', weights_only=False)
    return load_model(package).eval()


def read_audio(source):
    try:
        with sf.SoundFile(source) as file:
            rate = file.samplerate
            if (file.format not in ('WAV', 'WAVEX', 'FLAC', 'MP3')
                    or rate not in RATES or file.channels not in (1, 2)
                    or not 0 < file.frames <= rate * 600):
                raise SystemExit(2)
            samples = file.read(dtype='float32', always_2d=True)
    except (sf.SoundFileError, ValueError, OSError):
        raise SystemExit(2) from None
    audio = torch.from_numpy(samples.T)
    if audio.shape[1] < 2 or not torch.isfinite(audio).all():
        raise SystemExit(2)
    return audio, rate


@torch.inference_mode()
def separate(source, output):
    audio, rate = read_audio(source)
    model = model_for_cpu()
    audio = resample(audio, rate, model.samplerate).expand(2, -1)
    reference = audio.mean(dim=0)
    scale = reference.std().clamp_min(1e-6)
    normalized = (audio - reference.mean()) / scale
    stems = apply_model(model, normalized[None], shifts=0, split=True, overlap=0.25)[0]
    backing = sum(stem for name, stem in zip(model.sources, stems) if name != 'vocals') * scale
    if not torch.isfinite(backing).all():
        raise SystemExit(1)
    backing /= (backing.abs().max() / 0.98).clamp_min(1)
    sf.write(output, backing.T.numpy(), model.samplerate, format='WAV', subtype='PCM_16')


if __name__ == '__main__':
    torch.set_num_threads(min(4, torch.get_num_threads()))
    if sys.argv[1:] == ['--prepare']:
        model_for_cpu(prepare=True)
        print('本机 Demucs 已就绪')
    else:
        separate(*sys.argv[1:])
