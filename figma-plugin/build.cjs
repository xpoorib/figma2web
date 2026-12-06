const esbuild = require('esbuild');
const fs = require('fs');
fs.mkdirSync('dist', {recursive:true});
esbuild.buildSync({entryPoints:['src/code.ts'],bundle:true,outfile:'dist/code.js',target:'es2017'});
esbuild.buildSync({entryPoints:['src/ui.ts'],bundle:true,outfile:'dist/ui.js',target:'es2017'});
const js = fs.readFileSync('dist/ui.js','utf8').replace(/<\/script/gi,'<\\/script');
fs.writeFileSync('dist/ui.html',fs.readFileSync('src/ui.html','utf8').replace('<!--SCRIPT-->',`<script>${js}</script>`));
