import fs from 'node:fs';

export function inlineFontCss(css){
  return css.replace(/url\(['"]?fonts\/([\w.-]+\.woff2)['"]?\)/g,(_,name)=>{
    const bytes=fs.readFileSync(`assets/fonts/${name}`);
    if(bytes.subarray(0,4).toString()!=='wOF2')throw Error(`Invalid WOFF2 font: ${name}`);
    return `url(data:font/woff2;base64,${bytes.toString('base64')})`;
  });
}
