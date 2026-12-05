import {mkdir,copyFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..'),out=resolve(root,'dist');
await mkdir(out,{recursive:true});
for(const name of ['index.html','styles.css',...(await readdir(root)).filter(name=>name.endsWith('.js'))]) await copyFile(resolve(root,name),resolve(out,name));
await mkdir(resolve(out,'reference-data'),{recursive:true});
for(const name of ['recommended-albums.json','album-reference-LICENSE.txt','Plex-Music-Library.csv']) await copyFile(resolve(root,'reference-data',name),resolve(out,'reference-data',name));
console.log('Built static website; server code and credentials excluded.');
