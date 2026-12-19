import subprocess,sys,os,json
from pathlib import Path
folder=Path('shots')/sys.argv[1]
out=folder/(sys.argv[2]+'.mp4')
fps=int(sys.argv[3]) if len(sys.argv)>3 else 60
duration=(folder/'audio.f32').stat().st_size/44100/8
subprocess.run(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-y','-r',str(fps),'-f','h264','-i',str(folder/'video.h264'),'-f','f32le','-ar','44100','-ac','2','-i',str(folder/'audio.f32'),'-c:v','libx264','-preset','veryfast','-crf','18','-profile:v','high','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-af',f'loudnorm=I=-15:TP=-1.2:LRA=10,afade=t=out:st={duration-.58}:d=0.58','-ar','48000','-movflags','+faststart','-shortest',str(out)],check=True)
streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,duration,nb_frames','-of','json',str(out)]))['streams']
v,a=streams
assert v['codec_name']=='h264' and v['profile']=='High' and v['pix_fmt']=='yuv420p'
assert v['width']==1920 and v['height']==1080 and v['r_frame_rate']==f'{fps}/1'
assert a['codec_name']=='aac' and abs(float(a['duration'])-duration)<.075 and abs(float(v['duration'])-duration)<.075
print(out,round(out.stat().st_size/1024**2,1),'MiB',streams)
subprocess.run(['ffmpeg','-nostdin','-hide_banner','-v','error','-xerror','-i',str(out),'-f','null','-'],check=True)
