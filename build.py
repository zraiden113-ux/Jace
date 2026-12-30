"""Build the Veyvox release with the menu and race soundtracks."""
from pathlib import Path
import wave, json, tarfile, hashlib, sys, shutil, subprocess, os, re
from urllib.parse import urlsplit
base=Path(__file__).resolve().parent
web=base/'web'
version=os.environ.get('JACE_VERSION', '0.20.1')
if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', version):
    raise SystemExit('Versão inválida. Use MAJOR.MINOR.PATCH.')
sources=['2657f91f7397','b3e92c887422','c03115bb0948']
def integrate(folder):
    jobs=[]
    for n,id in enumerate(sources):
        dst=web/f'music{n}.wav'
        src=folder/f'music-60s-{id}.wav'
        if not src.exists():src=dst
        if not src.exists():raise SystemExit(f'Falta a faixa {n+1} ({id})')
        with wave.open(str(src)) as wav:
            assert wav.getnframes()==60*wav.getframerate()
            assert wav.getnchannels()==2 and wav.getsampwidth()==2
            data=wav.readframes(wav.getnframes())
            assert len(data)==wav.getnframes()*4 and any(data)
        jobs.append((src,dst))
    for src,dst in jobs:
        if src.resolve()!=dst.resolve():shutil.copyfile(src,dst)
def pack(url):
    if urlsplit(url).scheme!='https' or not urlsplit(url).hostname:raise SystemExit('Informe a URL HTTPS do pacote.')
    subprocess.run(['node','sync-physics.mjs','--check'],cwd=base,check=True)
    subprocess.run(['node','test.mjs'],cwd=base,check=True)
    subprocess.run(['node','sprite-test.mjs'],cwd=base,check=True)
    subprocess.run(['node','bridge-test.mjs'],cwd=base,check=True)
    subprocess.run(['node','traffic-test.mjs'],cwd=base,check=True)
    subprocess.run(['node','audio-test.mjs'],cwd=base,check=True)
    subprocess.run(['node','items-test.mjs'],cwd=base,check=True)
    subprocess.run(['node','music-test.mjs'],cwd=base,check=True)
    dist=base/'dist'
    dist.mkdir(exist_ok=True)
    target=dist/f'jace-plugin-{version}.tar.gz'
    files=['server.mjs']+['web/'+x for x in ['index.html','style.css','client.js','art.js','cars-data.js','cars.js','track.js','sound.js','physics.js','cover.png','icon.png','music0.wav','music1.wav','music2.wav','menu.wav']]
    with tarfile.open(target,'w:gz',format=tarfile.USTAR_FORMAT) as tar:
        for name in files:
            info=tar.gettarinfo(str(base/name),arcname=name)
            assert info.isfile()
            info.mode=0o644
            with (base/name).open('rb') as f:tar.addfile(info,f)
    with tarfile.open(target) as tar:
        assert tar.getnames()==files
        assert sum(x.size for x in tar)<100*1024**2
        for name in files:assert tar.extractfile(name).read()==(base/name).read_bytes()
    spec=dict(schemaVersion=1,apiVersion=1,id='jace',name='JACE',version=version,
        permissions=['voice.presence','profiles.read'],author='Jace',license='UNLICENSED',homepage='https://github.com/zraiden113-ux/Jace',description='Corridas antigravidade para um a seis pilotos. Três pistas, 13 carros, caixas de itens e bots.',
        minPlayers=1,maxPlayers=6,capabilities=dict(ranking=False,bots=True),
        bundle=dict(url=url,sha256=hashlib.sha256(target.read_bytes()).hexdigest(),sizeBytes=target.stat().st_size),
        entry=dict(server='server.mjs',client='web/index.html',icon='web/icon.png',cover='web/cover.png'))
    # Required by the VeyVox manifest parser before it starts the plugin.
    for field,limit in [('name',64),('description',500),('author',100),('license',64)]:
        if not isinstance(spec.get(field),str) or not 0<len(spec[field].strip())<=limit:
            raise SystemExit(f'Manifesto inválido: {field}')
    for path in spec['entry'].values():
        if path not in files:raise SystemExit(f'Entrada ausente no pacote: {path}')
    (dist/'manifest.json').write_text(json.dumps(spec,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
if __name__=='__main__':
    integrate(Path(sys.argv[1]) if len(sys.argv)>1 else web)
    if len(sys.argv)>2:pack(sys.argv[2])
