import sys,subprocess
from pathlib import Path
from PIL import Image
draft='check' in sys.argv
output=Path('shots','fort')
output.mkdir(parents=True,exist_ok=True)
clips={'arrival':5.94,'gate':10.51,'room':6.39,'climb':6.354,'roof':5.72,'lantern':6.05,'guns':6.76,'inside':6.96,'wall':5.84}
for key in sys.argv[1:]:
 if key not in clips:continue
 prefix=('check' if draft else '')+'ultracinemafortwalk_'
 name=prefix+key
 log=output/(name+'.log')
 with log.open('w') as file:
  subprocess.run(['node','scripts/record.mjs',name,'15' if draft else '60','832' if draft else '1920',str(clips[key]),'3000'],stdout=file,stderr=file,check=True)
 print(name,log.read_text().splitlines()[-1][-56:],flush=True)
 pics=sorted(Path('shots',name).glob('img*.jpg' if draft else 'frame*.png'))
 sheet=Image.new('RGB',(1350,((len(pics)+2)//3)*253))
 for j,frame in enumerate(pics):
  sheet.paste(Image.open(frame).resize((450,253)),(j%3*450,j//3*253))
 sheet.save(output/(name+'.jpg'),quality=92)
