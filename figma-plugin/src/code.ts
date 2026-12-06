figma.showUI(__html__, { width: 400, height: 380 });
figma.ui.onmessage = async (message: {type:string; mode?:string}) => {
 if (message.type !== 'export') return;
 try {
  const warnings: string[] = ['Fonts are not embedded; obtain licensed font files separately.', 'Some Figma features such as gradients, masks, effects and interactions may not be reproduced.'];
  const assets: any[] = []; const files: {path:string; bytes:Uint8Array}[] = [];
  const assetIds = new Set<string>();
  async function convert(n: any): Promise<any> {
   const box = n.absoluteBoundingBox || {x:n.x || 0,y:n.y || 0,width:n.width || 0,height:n.height || 0};
   const fills: any[] = [];
   if (Array.isArray(n.fills)) for (const f of n.fills) {
    if (f.visible === false) continue;
    if (f.type === 'SOLID') fills.push({type:'SOLID', color:{...f.color,a:f.opacity ?? 1}});
    else if (f.type === 'IMAGE' && f.imageHash) {
     fills.push({type:'IMAGE',imageRef:f.imageHash,scaleMode:f.scaleMode});
     if (!assetIds.has(f.imageHash)) { const image = figma.getImageByHash(f.imageHash); if (image) { const bytes = await image.getBytesAsync(); const ext = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg' : bytes[0] === 0x52 && bytes[1] === 0x49 ? 'webp' : 'png'; const path = `assets/images/${f.imageHash}.${ext}`; files.push({path,bytes}); assets.push({id:f.imageHash,kind:'image',fileName:`${f.imageHash}.${ext}`,path}); assetIds.add(f.imageHash); } else warnings.push(`Missing image ${f.imageHash}`); }
    } else { warnings.push(`Unsupported fill ${f.type} on ${n.name}`); }
   }
   const node:any = {id:n.id,name:n.name,type:n.type,x:box.x,y:box.y,width:box.width,height:box.height,visible:n.visible,opacity:n.opacity,fills,children:[]};
   if (typeof n.cornerRadius === 'number') node.cornerRadius=n.cornerRadius;
   if (n.layoutMode) node.layout={mode:n.layoutMode,itemSpacing:n.itemSpacing,padding:{top:n.paddingTop || 0,right:n.paddingRight || 0,bottom:n.paddingBottom || 0,left:n.paddingLeft || 0}};
   if (n.type==='TEXT') { const font=typeof n.fontName==='object' ? n.fontName : {}; node.text={characters:n.characters,style:{fontFamily:font.family,fontSize:typeof n.fontSize==='number'?n.fontSize:undefined,fontWeight:/bold/i.test(font.style||'')?700:400,color:fills[0]?.color}}; }
   if (['VECTOR','BOOLEAN_OPERATION','POLYGON','STAR','LINE'].includes(n.type)) {
    try { const bytes=await n.exportAsync({format:'SVG'}); const path=`assets/icons/${n.id.replace(/[^a-z0-9]/gi,'-')}.svg`; files.push({path,bytes}); assets.push({id:n.id,kind:'icon',fileName:path.split('/').pop(),path,nodeId:n.id}); } catch { warnings.push(`Could not export vector ${n.name}`); }
   }
   for (const c of n.children || []) node.children.push(await convert(c));
   return node;
  }
  const pages:any[]=[];
  const selected = message.mode === 'selection' ? figma.currentPage.selection : [];
  const sourcePages = message.mode === 'document' ? figma.root.children : [figma.currentPage];
  for (const page of sourcePages) { await page.loadAsync(); const roots = message.mode === 'selection' ? selected : page.children; if (!roots.length) { warnings.push(`No nodes selected or available on ${page.name}`); continue; } const children=[]; for (const n of roots) children.push(await convert(n)); pages.push({id:page.id,name:page.name,children}); figma.ui.postMessage({type:'progress',text:`Processed ${page.name}`}); }
  const doc={schemaVersion:'1.0.0',source:{kind:'plugin-export',documentName:figma.root.name},exportedAt:new Date().toISOString(),pages,assets,warnings,unsupportedFeatures:[]};
  const manifest={exportVersion:'1.0.0',documentName:figma.root.name,exportedAt:doc.exportedAt,exportedPageIds:pages.map(p=>p.id),assets,warnings,unsupportedFeatures:[]};
  figma.ui.postMessage({type:'done',doc,manifest,files});
 } catch (e) { figma.ui.postMessage({type:'error',text:String(e)}); }
};
