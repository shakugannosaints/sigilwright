"""Assemble the 60 s Sigilwright trailer from recorded clips, caption overlays, end card and score."""
import subprocess, os

P = '/home/ubuntu/promo'
SEG = f'{P}/seg'
os.makedirs(SEG, exist_ok=True)
FPS = 30

def run(args):
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', *args], check=True)

def seg(name, src, start, end, out_len, cap=None, cap_in=0.6, cap_out=None, fin=0.3, fout=0.3):
    """Trim [start,end] of src, retime to out_len seconds, fade from/to black, optional caption."""
    speed = (end - start) / out_len
    v = (f"[0:v]trim={start}:{end},setpts=(PTS-STARTPTS)/{speed:.5f},fps={FPS},scale=1920:1080,"
         f"trim=duration={out_len},setpts=PTS-STARTPTS")
    if fin: v += f",fade=in:st=0:d={fin}"
    if fout: v += f",fade=out:st={out_len - fout:.3f}:d={fout}"
    v += "[v]"
    inputs = ['-i', src]
    if cap:
        co = cap_out if cap_out is not None else out_len - 0.5
        v += (f";[1:v]format=rgba,fade=in:st={cap_in}:d=0.5:alpha=1,fade=out:st={co - 0.5:.3f}:d=0.5:alpha=1[c]"
              f";[v][c]overlay=0:0:shortest=0:eof_action=pass[v]")
        inputs += ['-loop', '1', '-t', str(out_len), '-i', f'{P}/cards/{cap}.png']
    run([*inputs, '-filter_complex', v, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
         '-pix_fmt', 'yuv420p', '-r', str(FPS), f'{SEG}/{name}.mp4'])
    return f'{SEG}/{name}.mp4'

parts = []
C = f'{P}/clips'
parts.append(seg('01_title', f'{C}/title.mp4', 0.8, 6.8, 6.0, fin=0.8, fout=0.4))
parts.append(seg('02_draw', f'{C}/draw.mp4', 0.5, 31.7, 12.0, cap='c1', cap_in=0.8, cap_out=6.5))
parts.append(seg('03_rite', f'{C}/rite.mp4', 0.4, 12.4, 7.0, cap='c2', cap_in=0.5, cap_out=6.6))
parts.append(seg('04_bp', f'{C}/blueprint.mp4', 0.3, 28.3, 6.0, cap='c3', cap_in=0.4, cap_out=5.6))
views = []
for i, v in enumerate(['ley', 'codex', 'album', 'stars']):
    views.append(seg(f'05_{i}_{v}', f'{C}/v-{v}.mp4', 0.8, 2.8, 2.0, fin=0.15 if i else 0.3, fout=0.15 if i < 3 else 0.3))
mont = []
for i, d in enumerate(['alb-C12H', 'alb-RL12', 'alb-RN12', 'alb-SP5', 'alb-YAN']):
    mont.append(seg(f'06_{i}_{d}', f'{C}/m-{d}.mp4', 0.2, 2.4, 2.2, fin=0.25 if i == 0 else 0, fout=0.4 if i == 4 else 0))
parts += views + mont

# End card: slow push-in on the still, fade in from black; music tail carries it.
END = 10.0
run(['-loop', '1', '-framerate', str(FPS), '-t', str(END), '-i', f'{P}/cards/end.png', '-filter_complex',
     f"[0:v]scale=3840:2160,zoompan=z='1+0.035*on/{int(END*FPS)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps={FPS},"
     f"fade=in:st=0:d=1.2,fade=out:st={END-1.4}:d=1.4[v]", '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
     '-pix_fmt', 'yuv420p', '-r', str(FPS), f'{SEG}/07_end.mp4'])
parts.append(f'{SEG}/07_end.mp4')

with open(f'{SEG}/list.txt', 'w') as f:
    for p in parts:
        f.write(f"file '{p}'\n")
run(['-f', 'concat', '-safe', '0', '-i', f'{SEG}/list.txt', '-c', 'copy', f'{SEG}/video.mp4'])
dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f'{SEG}/video.mp4']))
print('video', dur)
run(['-i', f'{SEG}/video.mp4', '-i', f'{P}/audio/score.mp3', '-filter_complex',
     f"[1:a]atrim=0:{dur},afade=in:st=0:d=0.5,afade=out:st={dur-2.5:.2f}:d=2.5,loudnorm=I=-16:TP=-1.5:LRA=11[a]",
     '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
     f'{P}/Sigilwright_Trailer.mp4'])
print('done')
