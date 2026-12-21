"use client";
import {useEffect,useState} from "react";
import {useAuth} from "@/lib/auth/AuthContext";
import {supabase} from "@/lib/supabaseClient";
import {INTEREST_SELECT,isMissingTableError,type InterestRow} from "@/lib/learningSpace";
export type InterestsState={status:"loading"|"ready"|"unavailable"|"error"|"guest";topics:string[];rows:InterestRow[];reload:()=>void};
export function useInterests():InterestsState{const{user}=useAuth();const[nonce,setNonce]=useState(0);const[state,setState]=useState<Omit<InterestsState,"reload">>({status:"loading",topics:[],rows:[]});
useEffect(()=>{let live=true;if(user===undefined){setState({status:"loading",topics:[],rows:[]});return;}if(!user){setState({status:"guest",topics:[],rows:[]});return;}setState(s=>({...s,status:"loading"}));supabase.from("user_interests").select(INTEREST_SELECT).eq("user_id",user.id).order("created_at",{ascending:false}).then(({data,error})=>{if(!live)return;if(error){setState({status:isMissingTableError(error)?"unavailable":"error",topics:[],rows:[]});return;}const rows=(data??[]) as InterestRow[];setState({status:"ready",rows,topics:rows.map(r=>r.topic)});});return()=>{live=false};},[user,nonce]);
return{...state,reload:()=>setNonce(n=>n+1)};}
