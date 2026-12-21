import { normalizeSearchText, type Validation } from "./learning";

export type InterestRow={user_id:string;topic:string;created_at:string};
export type SeriesSaveRow={user_id:string;series_id:string;created_at:string};
export type LessonNoteRow={id:string;user_id:string;lesson_id:string;body:string;created_at:string;updated_at:string};
export type ProjectRow={id:string;owner_id:string;title:string;description:string|null;url:string|null;image_url:string|null;is_published:boolean;created_at:string;updated_at:string};
export type SkillEvidenceRow={id:string;owner_id:string;skill_id:string;project_id:string|null;post_id:string|null;note:string|null;is_published:boolean;created_at:string};
export const INTEREST_SELECT="user_id, topic, created_at";
export const SERIES_SAVE_SELECT="user_id, series_id, created_at";
export const LESSON_NOTE_SELECT="id, user_id, lesson_id, body, created_at, updated_at";
export const PROJECT_SELECT="id, owner_id, title, description, url, image_url, is_published, created_at, updated_at";
export const EVIDENCE_SELECT="id, owner_id, skill_id, project_id, post_id, note, is_published, created_at";
export const MAX_INTERESTS=12;
export function isMissingTableError(error:{code?:string;message?:string}|null|undefined){return !!error&&(error.code==="PGRST205"||error.code==="42P01"||/schema cache|does not exist/i.test(error.message??""));}
export function validateTopic(raw:string):Validation<string>{const topic=raw.trim().replace(/\s+/g," ");return topic.length>=1&&topic.length<=80?{ok:true,value:topic}:{ok:false,error:"topic"};}
export function validateNote(raw:string):Validation<string>{const body=raw.trim();return body.length>=1&&body.length<=2000?{ok:true,value:body}:{ok:false,error:"body"};}
function httpsUrl(raw?:string|null):Validation<string|null>{const v=raw?.trim();if(!v)return{ok:true,value:null};if(v.length>2048)return{ok:false,error:"url"};try{const u=new URL(v);if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes("."))return{ok:false,error:"url"};return{ok:true,value:u.toString()};}catch{return{ok:false,error:"url"};}}
export type ProjectInput={title:string;description:string|null;url:string|null;image_url:string|null;is_published:boolean};
export function validateProjectInput(input:{title:string;description?:string|null;url?:string|null;imageUrl?:string|null;isPublished?:boolean}):Validation<ProjectInput>{const title=input.title.trim();if(title.length<1||title.length>120)return{ok:false,error:"title"};const description=input.description?.trim()||null;if(description&&description.length>1000)return{ok:false,error:"description"};const url=httpsUrl(input.url);if(!url.ok)return url;const image=httpsUrl(input.imageUrl);if(!image.ok)return image;return{ok:true,value:{title,description,url:url.value,image_url:image.value,is_published:!!input.isPublished}};}
export function validateEvidenceInput(input:{skillId:string;projectId?:string|null;postId?:string|null;note?:string|null;isPublished?:boolean}):Validation<{skill_id:string;project_id:string|null;post_id:string|null;note:string|null;is_published:boolean}>{const project_id=input.projectId||null,post_id=input.postId||null;if(!input.skillId)return{ok:false,error:"skill"};if((project_id?1:0)+(post_id?1:0)!==1)return{ok:false,error:"target"};const note=input.note?.trim()||null;if(note&&note.length>500)return{ok:false,error:"note"};return{ok:true,value:{skill_id:input.skillId,project_id,post_id,note,is_published:!!input.isPublished}};}
export function topicMatchesText(topic:string,text:string){const fold=(v:string)=>normalizeSearchText(v).replace(/ة/g,"ه");const t=fold(topic),h=fold(text);return !!t&&h.includes(t);}
export function partitionByInterests<T>(items:T[],topics:string[],text:(item:T)=>string){if(!topics.length)return{matched:[] as T[],rest:items};const matched:T[]=[],rest:T[]=[];for(const item of items)(topics.some(topic=>topicMatchesText(topic,text(item)))?matched:rest).push(item);return{matched,rest};}
