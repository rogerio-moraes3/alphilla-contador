import {privateBridge} from '../../server/bridge.mjs'
import {api} from '../../server/v5.mjs'
// Homologação. Nenhum provedor financeiro é injetado nesta distribuição.
export async function onRequest({request,env}){
  try{return await api(request,env,privateBridge(env,null))}
  catch{return Response.json({message:'Serviço temporariamente indisponível.'},{status:503,headers:{'Cache-Control':'no-store'}})}
}
