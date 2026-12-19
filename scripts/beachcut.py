from pathlib import Path
from subprocess import check_output
from functools import lru_cache
import numpy as np
from cut import cut

root = Path('shots')
rate = 44100
@lru_cache(None)
def raw(n):
    path = 'public/audio/'+n+'.mp3'
    data = check_output(['ffmpeg','-v','error','-i',path,'-ac','2','-ar','44100','-f','f32le','-'])
    return np.frombuffer(data, dtype='<f4').reshape(-1,2)
def beach_cut(name, clips, song='cruise', start=0):
    prepared = []
    t = round(start*rate)
    for k,a,b in clips:
        folder = root/('ultracinema'+k)
        out = root/('matched'+k)
        out.mkdir(exist_ok=True)
        (out/'video.h264').unlink(missing_ok=True)
        (out/'video.h264').symlink_to((folder/'video.h264').resolve())
        track = np.fromfile(folder/'audio.f32', dtype='<f4').reshape(-1,2)
        # Use one continuous bed of in-game music and waves under the original foley.
        head = 264
        n = len(track) - head
        level = (1-np.exp(-np.arange(n)/(rate*.19)))[:,None]
        track[head:] -= (.354*raw('cruise')[:n] + .105*raw('surf')[:n])*level
        first, last = round(a*rate),round(b*rate)
        samples=last-first
        assert last<=len(track)
        surf = raw('surf')
        track[first:last] += .274*raw(song)[t:t+samples]+.125*surf[np.arange(t,t+samples)%len(surf)]
        t += samples
        track.tofile(out/'audio.f32')
        prepared.append((out.name,a,b))
    cut(name, prepared)

if __name__=='__main__':
    beach_cut('Cliff-House', [('cliffwalk_'+k,a,b) for k,a,b in [
        ('drive',.3,4.9),('front',.55,4.25),('stairs',.7,6.75),('sea',.55,4.4),('trail',.8,7.3)
    ]])
