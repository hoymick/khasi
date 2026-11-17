import fs from 'node:fs';import {build} from 'esbuild';import {inlineFontCss} from './font-css.mjs';
fs.mkdirSync('dist',{recursive:true});fs.copyFileSync('src/style.css','dist/style.css');fs.cpSync('assets/fonts','dist/fonts',{recursive:true});
await build({entryPoints:['src/app.js'],bundle:true,minify:true,format:'iife',outfile:'dist/app.js',target:'es2022',legalComments:'none',define:{KHASI_DEWEB:'false',KHASI_DEWEB_CONTRACT:'null'}});
let html=fs.readFileSync('src/index.html','utf8');fs.writeFileSync('dist/index.html',html);
html=html.replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+inlineFontCss(fs.readFileSync('dist/style.css','utf8'))+'</style>').replace('<script src="app.js"></script>',()=>'<script>'+fs.readFileSync('dist/app.js','utf8').replace(/<\/script/gi,'<\\/script')+'</script>');
fs.mkdirSync('dist/server',{recursive:true});await build({entryPoints:['src/server.js'],bundle:true,minify:true,format:'esm',outfile:'dist/server/index.js',target:'es2022',legalComments:'none',define:{APP_HTML:JSON.stringify(html)}});fs.copyFileSync('dist/server/index.js','cloudflare-worker.mjs');console.log('Built standalone Worker and browser app.');
