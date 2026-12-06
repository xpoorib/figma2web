import {describe,it,expect} from 'vitest';
import {parseFigmaUrl, analyzeDocument, generateSite, validateSite, importPluginExport} from '@figma2web/conversion-engine';
import {validateDocument,validateMappings} from '@figma2web/design-schema';
const node=(id:string,name:string)=>({id,name,type:'FRAME' as const,x:0,y:0,width:1440,height:900,children:[{id:id+'t',name:'Heading',type:'TEXT' as const,x:10,y:10,width:200,height:60,text:{characters:'Hello',style:{fontSize:32}}}]});
const doc:any={schemaVersion:'1.0.0',source:{kind:'plugin-export',documentName:'Test'},exportedAt:'2025-01-01',pages:[{id:'p',name:'Page',children:[node('a','Home'),node('b','About')]}],assets:[],warnings:[],unsupportedFeatures:[]};
describe('design workflow',()=>{
 it('validates Figma URLs',()=>{expect(parseFigmaUrl('https://www.figma.com/design/abcd/Test?node-id=1-2')).toEqual({fileKey:'abcd',nodeId:'1:2'});expect(parseFigmaUrl('https://evilfigma.com/design/abcd')).toBeNull()});
 it('validates schema and plugin versions',()=>{expect(validateDocument(doc).ok).toBe(true);expect(validateDocument({...doc,schemaVersion:'2'}).ok).toBe(false);expect(importPluginExport({exportVersion:'0',exportedPageIds:[]},doc).errors.length).toBeGreaterThan(0)});
 it('detects frames and requires unique safe mappings',()=>{const a=analyzeDocument(doc);expect(a.pages).toHaveLength(2);expect(validateMappings(a.pages).ok).toBe(true);expect(validateMappings(a.pages.map(p=>({...p,route:'/'}))).ok).toBe(false);expect(validateMappings(a.pages.map((p,i)=>i?{...p,route:'/../x.html'}:p)).ok).toBe(false)});
 it('generates and validates separate pages with correct relative links',()=>{const a=analyzeDocument(doc);a.pages[1].route='/pages/about.html';const site=generateSite(doc,a.pages);expect(site.files.has('index.html')).toBe(true);expect(site.files.has('pages/about.html')).toBe(true);expect(String(site.files.get('pages/about.html'))).toContain('../css/style.css');expect(validateSite(site,{requireHome:true}).passed).toBe(true)});
});
