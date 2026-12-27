import type { Trip } from "../model";

export function parseSavedTrips(raw:string|null):Trip[]|null {
  if(raw===null)return null;
  try{
    const data:unknown=JSON.parse(raw);
    if(!Array.isArray(data))return null;
    const valid=data.every(t=>t&&typeof t==="object" &&
      ["id","name","place","start","end","owner"].every(k=>typeof t[k]==="string") &&
      ["members","events","expenses","payments"].every(k=>Array.isArray(t[k])) &&
      Number.isSafeInteger(t.version)&&t.version>=0);
    return valid?data:null;
  }catch{return null;}
}

export function parseFavoriteIds(raw:string|null):string[]{
  try{
    const data:unknown=JSON.parse(raw??"[]");
    return Array.isArray(data)?[...new Set(data.filter((id):id is string=>typeof id==="string"&&Boolean(id)))]:[];
  }catch{return [];}
}
