"""Choose the three previously generated WAV recordings and install them."""
from pathlib import Path
from tkinter import Tk, filedialog, messagebox
from build import integrate, web, sources
from tempfile import TemporaryDirectory
from shutil import copyfile
root=Tk()
root.withdraw()
try:
    with TemporaryDirectory(prefix="jace-music-") as temp:
        staging=Path(temp)
        for k,name in enumerate(["Órbita Zero (espaço)","Neon 88 (cidade)","Baía Solar (litoral)"]):
            selected=filedialog.askopenfilename(parent=root,title="Escolha o WAV de "+name,filetypes=[("Áudio WAV","*.wav")])
            if not selected:
                print("Importação cancelada. Arquivos existentes preservados.")
                break
            copyfile(selected,staging/f"music-60s-{sources[k]}.wav")
        else:
            integrate(staging)
            messagebox.showinfo("Jace","Três músicas instaladas! Abra Jogar.cmd para testar.",parent=root)
            print("Músicas instaladas em web/music0.wav, music1.wav e music2.wav.")
except (OSError,AssertionError,ValueError,EOFError) as err:
    messagebox.showerror("Jace","Os arquivos não puderam ser instalados. Selecione os três WAVs originais de 60 segundos em PCM estéreo 16 bits.",parent=root)
finally:
    root.destroy()
