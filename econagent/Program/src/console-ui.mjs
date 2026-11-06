// EconAgent v2.1.1/2.1.2 - tydelige beskeder i konsollen. Kun visning; ingen logik.
// Farver bruges kun i en rigtig terminal og kan slås fra med NO_COLOR=1.
const COLORS={stop:'\x1b[1;31m',ok:'\x1b[1;32m',warn:'\x1b[1;33m',info:'\x1b[1;36m'};
const RESET='\x1b[0m';
const TITLES={stop:'STOP',ok:'OK',warn:'BEMÆRK',info:'INFO'};
function useColor(stream){return Boolean(stream?.isTTY)&&!process.env.NO_COLOR;}
function width(stream){const c=Number(stream?.columns)||100;return Math.max(50,Math.min(110,c-2));}
function wrap(text,max){
  const out=[];
  for(const para of String(text).split('\n')){
    if(para.length<=max){out.push(para);continue;}
    const indent=/^• /.test(para)?'  ':'';
    const words=para.split(/\s+/).filter(Boolean);let line='';
    for(let w of words){
      const room=max-(out.length&&line===''&&indent?indent.length:0);
      while(w.length>room){if(line){out.push(line);line='';}out.push(w.slice(0,room));w=w.slice(room);}
      if(!line)line=w;else if(line.length+1+w.length<=max)line+=' '+w;else{out.push(line);line=indent+w;}
    }
    if(line)out.push(line);
  }
  return out;
}
// Fjerner gentagne 'STOP:'-præfikser og deler sammensatte beskeder op i punkter.
export function splitMessage(message){
  let s=String(message??'').trim();
  while(/^STOP\s*:\s*/i.test(s))s=s.replace(/^STOP\s*:\s*/i,'');
  return s.split(/\s\|\s|\n-\s*|\n/).map(x=>x.trim()).filter(Boolean);
}
export function formatBox(kind,title,lines,{color=false,boxWidth=100}={}){
  const inner=boxWidth-4,items=[];
  for(const l of (Array.isArray(lines)?lines:[lines]))items.push(...wrap(l,inner));
  const head=` ${title||TITLES[kind]||''} `;
  const top='┌─'+head+'─'.repeat(Math.max(0,boxWidth-3-head.length))+'┐';
  const body=items.map(l=>'│ '+l.padEnd(inner)+' │');
  const bottom='└'+'─'.repeat(boxWidth-2)+'┘';
  const text=[top,...body,bottom].join('\n');
  return color&&COLORS[kind]?text.split('\n').map(l=>COLORS[kind]+l+RESET).join('\n'):text;
}
export function box(kind,title,lines,stream=kind==='stop'?process.stderr:process.stdout){
  stream.write('\n'+formatBox(kind,title,lines,{color:useColor(stream),boxWidth:width(stream)})+'\n');
}
export function stopBox(message,extra=[]){
  const parts=splitMessage(message);
  const lines=parts.length>1?parts.map(p=>'• '+p):parts;
  box('stop','STOP',[...lines,...(extra.length?['',...extra]:[])]);
}

// Agreement-number-only confirmation for all sources.
export function normalizeConfirmationText(value){return String(value??'').trim().toLocaleUpperCase('da-DK');}
export function isConfirmation(answer,agreement){
  const value=String(answer??'').trim();
  return /^\d+$/.test(value)&&value===String(agreement).trim();
}
