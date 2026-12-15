const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const ts=require('../club-console/node_modules/typescript');
const jsx=require('../club-console/node_modules/react/jsx-runtime');
for(const app of ['club-console','registrar-console']){
  const slots=[],effects=[],wheel={};let index=0;
  const hooks={useState(initial){const i=index++;if(!(i in slots))slots[i]=initial;return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next}]},useRef(initial){const i=index++;if(!(i in slots))slots[i]={current:initial};return slots[i]},useEffect(fn){if(!effects.length)effects.push(fn)}};
  const ctx={exports:{},ResizeObserver:class{observe(){}disconnect(){}},require:name=>name==='react'?hooks:name==='react/jsx-runtime'?jsx:(()=>{throw Error(name)})()};
  vm.createContext(ctx);vm.runInContext(ts.transpileModule(fs.readFileSync(__dirname+'/../'+app+'/components/ZoomableImage.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,ctx);
  const bound=ctx.exports.boundPhotoView;
  const plain=v=>JSON.parse(JSON.stringify(v));
  assert.deepEqual(plain(bound({zoom:.1,x:100,y:100},400,300,800,600)),{zoom:1,x:0,y:0});
  assert.deepEqual(plain(bound({zoom:9,x:9999,y:-9999},400,300,800,600)),{zoom:4,x:600,y:-450});
  assert.deepEqual(plain(bound({zoom:2,x:9999,y:9999},800,300,400,800)),{zoom:2,x:0,y:150},'portrait image cannot pan across horizontal letterboxing');
  assert.deepEqual(plain(bound({zoom:2,x:10,y:10},0,0,0,0)),{zoom:2,x:0,y:0});
  let captures=0,releases=0,prevented=0,stopped=0;
  const frame={clientWidth:400,clientHeight:300,addEventListener:(name,fn)=>{wheel[name]=fn},removeEventListener(){},setPointerCapture(){captures++},hasPointerCapture:()=>true,releasePointerCapture(){releases++}};
  function render(){index=0;const tree=ctx.exports.ZoomableImage({src:'synthetic-photo',alt:'QA image'});const nodes=[];function walk(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(walk);return}nodes.push(n);walk(n.props?.children)}walk(tree);const stage=nodes.find(n=>n.props.className==='photo-zoom-stage');stage.props.ref.current=frame;nodes.find(n=>n.type==='img').props.ref.current={naturalWidth:800,naturalHeight:600};return {nodes,stage,button:name=>nodes.find(n=>n.type==='button'&&n.props['aria-label']===name),zoom:()=>Number(nodes.find(n=>n.type==='output').props.children[0]||0)};}
  const event=(extra={})=>({button:0,pointerId:1,clientX:10,clientY:20,currentTarget:frame,preventDefault(){prevented++},stopPropagation(){stopped++},...extra});
  let view=render();view.stage.props.onPointerDown(event());assert.equal(captures,0,'fit image must not start drag');
  for(let n=0;n<20;n++){view.button('Zoom in').props.onClick();view=render();}
  assert.equal(slots[0].zoom,4);assert.equal(view.button('Zoom in').props.disabled,true);
  view.button('Reset zoom').props.onClick();view=render();view.stage.props.onDoubleClick();view=render();assert.equal(slots[0].zoom,2);
  view.stage.props.onPointerDown(event());view.stage.props.onPointerMove(event({clientX:1010,clientY:1020}));view=render();assert.deepEqual(plain(slots[0]),{zoom:2,x:200,y:150});assert.equal(captures,1);
  view.stage.props.onPointerUp(event());assert.equal(releases,1);
  view.stage.props.onKeyDown(event({key:'ArrowLeft'}));assert.ok(stopped>0,'zoomed arrow handling must not switch outer photo');
  view.stage.props.onDoubleClick();view=render();assert.deepEqual(plain(slots[0]),{zoom:1,x:0,y:0});
  const cleanup=effects[0]();wheel.wheel(event({ctrlKey:true,deltaY:-100}));assert.equal(slots[0].zoom,1,'browser zoom shortcut is preserved');wheel.wheel(event({ctrlKey:false,metaKey:false,deltaY:-100}));assert.equal(slots[0].zoom,1.25);
  for(let n=0;n<8;n++){view=render();view.button('Zoom out').props.onClick();}view=render();assert.equal(slots[0].zoom,1);assert.equal(view.button('Zoom out').props.disabled,true);assert.equal(slots[0].x,0);assert.equal(slots[0].y,0);
  cleanup();assert.ok(prevented>0);
}
console.log('PASS: both photo viewers clamp zoom/pan, respect image aspect ratio, capture/release drag, reset to fit, handle double-click and keyboard, preserve browser zoom and bound wheel zoom.');
