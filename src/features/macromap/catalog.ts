import { type Definition, type Parameter, type ParameterValue, uid } from "./model";
export const MANUAL = "https://www.ableton.com/en/manual/live-audio-effect-reference/";
const n = (value:number):ParameterValue => ({kind:"number",value});
const b = (value:boolean):ParameterValue => ({kind:"boolean",value});
export function parameter(id:string,name:string,group:string,section:string, fields:Partial<Parameter> = {}):Parameter {
  const p:Parameter = {id,name,aliases:[],group,type:"continuous",unit:null,minimum:null,maximum:null,options:[],step:null,default:null,special:[],conditions:[],hostMappable:"unknown",nativeAdapter:null,evidence:[],...fields};
  p.evidence = [{fields:["name","type",...(p.unit!==null?["unit"]:[]),...(p.minimum?["minimum"]:[]),...(p.maximum?["maximum"]:[]),...(p.options.length?["options"]:[]),...(p.conditions.length?["conditions"]:[])],source:MANUAL,section,checked:"2026-09-12",scope:"Live 12 online manual; minor build unknown",kind:"manual"}];
  return p;
}
function device(id:string,product:string,parameters:Parameter[],configurations:Definition["configurations"] = []):Definition { return {id:`ableton.${id}`,revision:"2026-09-12.1",vendor:"Ableton",product,versionScope:"Live 12 online manual · minor build unknown",custom:false,parameters,configurations}; }
const on = (key:string,reason:string) => [{key,values:["On"],reason}];
const filterTypes=["Low-pass","High-pass","Band-pass","Notch","Morph","DJ","Comb","Resampling","Notch + LP","Vowel"];
const curves=["Analog Clip","Soft Sine","Bass Shaper","Medium Curve","Hard Curve","Sinoid Fold","Digital Clip","Waveshaper"];
export const CATALOG:Definition[] = [
  device("utility","Utility",[
    parameter("gain","Gain","Output","28.40 Utility",{unit:"dB",minimum:{kind:"special",token:"negative-infinity"},maximum:n(35),special:["negative-infinity"],aliases:["volume"]}),
    parameter("mono","Mono","Stereo","28.40 Utility",{type:"boolean",minimum:b(false),maximum:b(true)}),
    parameter("bass-mono","Bass Mono","Bass","28.40 Utility",{type:"boolean",minimum:b(false),maximum:b(true)}),
    parameter("bass-mono-frequency","Bass Mono Frequency","Bass","28.40 Utility",{unit:"Hz",minimum:n(50),maximum:n(500),conditions:on("bass-mono","Bass Mono must be planned On; confirm the switch in Live.")}),
  ],[{key:"bass-mono",label:"Bass Mono",options:["Off","On"]}]),
  device("auto-filter","Auto Filter",[
    parameter("freq","Freq","Filter","28.2.1 Filter Types",{aliases:["frequency","cutoff"],conditions:[{key:"filter-type",values:filterTypes.filter(x=>!['DJ','Vowel'].includes(x)),reason:"Freq is replaced by Control in DJ mode and Pitch in Vowel mode. Bounds and UI unit require target-version evidence."}]}),
    parameter("res","Res","Filter","28.2.1 Filter Types",{aliases:["resonance"],conditions:[{key:"filter-type",values:filterTypes.filter(x=>!['Vowel','Resampling'].includes(x)),reason:"Res is disabled in Resampling and replaced by Formant in Vowel mode."}]}),
    parameter("pitch","Pitch","Filter","28.2.1 Filter Types",{unit:"semitones",conditions:[{key:"filter-type",values:["Vowel"],reason:"Pitch is available in Vowel mode."}]}),
    parameter("control","Control","Filter","28.2.1 Filter Types",{unit:"%",conditions:[{key:"filter-type",values:["DJ"],reason:"Control is available in DJ mode."}]}),
    parameter("lfo-rate","Rate","LFO","28.2.3 LFO Controls",{unit:"Hz",conditions:[{key:"lfo-time",values:["Frequency"],reason:"Rate in Hertz requires Frequency mode; other time modes use different domains."}]}),
    parameter("lfo-time","Time","LFO","28.2.3 LFO Controls",{unit:"s",conditions:[{key:"lfo-time",values:["Time"],reason:"Time in seconds requires Time mode."}]}),
  ],[{key:"filter-type",label:"Filter type",options:filterTypes},{key:"lfo-time",label:"LFO time mode",options:["Frequency","Time","Tempo-synced beat divisions","Sixteenth note values"]}]),
  device("saturator","Saturator",[
    parameter("drive","Drive","Input","28.34 Saturator",{aliases:["input gain"]}),
    parameter("output","Output","Output","28.34 Saturator"),
    parameter("dry-wet","Dry/Wet","Output","28.34 Saturator",{unit:"%",maximum:n(100),aliases:["mix"]}),
    parameter("bass-threshold","Bass Shaper Threshold","Shaper","28.34 Saturator",{unit:"dB",minimum:n(-50),maximum:n(0),conditions:[{key:"curve",values:["Bass Shaper"],reason:"Threshold is available for the Bass Shaper curve."}]}),
  ],[{key:"curve",label:"Curve type",options:curves}]),
];
export function customDefinition(product:string,parameterName:string,type:Parameter["type"]="continuous",unit:string|null=null, options:string[]=[]):Definition {
  const p:Parameter={id:uid(),name:parameterName,group:"Custom",aliases:[],type,unit,minimum:null,maximum:null,default:null,step:type==="stepped"?1:null,options:options.map(label=>({id:uid(),label})),special:[],conditions:[],hostMappable:"unknown",nativeAdapter:null,evidence:[{fields:["name","type",...(unit?["unit"]:[])],source:"User-entered planning reference",section:"Not manufacturer verified",checked:new Date().toISOString().slice(0,10),scope:"Custom; version unknown",kind:"custom"}]};
  if(type==="boolean") {p.minimum=b(false);p.maximum=b(true);}
  return {id:`custom.${uid()}`,revision:"1",vendor:"Custom",product,versionScope:"User reference · version unknown",custom:true,parameters:[p],configurations:[]};
}
