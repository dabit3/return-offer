import json
from pathlib import Path
from subprocess import run, check_output
import sys

def cut(name, clips):
    root=Path('shots')
    out=root/(name+'.mp4')
    sources=list(dict.fromkeys(key for key,_,_ in clips))
    cmd=['ffmpeg','-hide_banner','-nostdin','-loglevel','error','-y']
    filters=[]
    for i,key in enumerate(sources):
        folder=root/key
        cmd.extend(['-r','60','-f','h264','-i',str(folder/'video.h264'),'-f','f32le','-ar','44100','-ac','2','-i',str(folder/'audio.f32')])
        ids=[str(n) for n,clip in enumerate(clips) if clip[0]==key]
        filters += [f'[{2*i}:v]split={len(ids)}'+''.join('[v'+n+']' for n in ids),
                    f'[{2*i+1}:a]asplit={len(ids)}'+''.join('[a'+n+']' for n in ids)]
    for j,(key,start,stop) in enumerate(clips):
        seconds=stop-start
        end=seconds-(.48 if j==len(clips)-1 else .035)
        filters += [f'[v{j}]trim=start_frame={round(start*60)}:end_frame={round(stop*60)},setpts=PTS-STARTPTS[p{j}]',
                    f'[a{j}]atrim=start={start}:end={stop},asetpts=PTS-STARTPTS,afade=t=in:d=0.025,afade=t=out:st={end:.4f}:d={seconds-end:.4f}[t{j}]']
    filters.append(''.join(f'[p{i}][t{i}]' for i in range(len(clips)))+f'concat=n={len(clips)}:v=1:a=1[outv][main]')
    filters.append('[main]loudnorm=I=-15:TP=-1.2:LRA=10[outa]')
    cmd.extend(['-filter_complex',';'.join(filters),'-map','[outv]','-map','[outa]','-c:v','libx264','-crf','18','-preset','veryfast','-profile:v','high','-pix_fmt','yuv420p','-r','60','-c:a','aac','-ar','48000','-b:a','192k','-movflags','+faststart',str(out)])
    run(cmd,check=True)
    verify(out,sum((round(b*60)-round(a*60))/60 for k,a,b in clips))

def verify(out,duration):
    v,a=json.loads(check_output(['ffprobe','-v','error','-show_entries','stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,duration,nb_frames','-of','json',str(out)]))['streams']
    assert v['codec_name']=='h264' and v['profile']=='High' and v['pix_fmt']=='yuv420p'
    assert v['width']==1920 and v['height']==1080 and v['r_frame_rate']=='60/1'
    assert a['codec_name']=='aac' and abs(float(a['duration'])-duration)<.075 and abs(float(v['duration'])-duration)<.075
    print(out,round(out.stat().st_size/1024**2,1),'MiB',v,a,flush=True)
    run(['ffmpeg','-nostdin','-hide_banner','-v','error','-xerror','-i',str(out),'-f','null','-'],check=True)

if __name__=='__main__':
    cut(sys.argv[1],[(k,float(a),float(b)) for k,a,b in [arg.split(',') for arg in sys.argv[2:]]])
