// Browser calls only the local application server. Provider credentials never
// enter this module, browser storage, or the generated static site.
export class MemoryAIError extends Error {
  constructor(code, message) { super(message); this.name='MemoryAIError'; this.code=code; }
}

export function createGenerationScope() {
  let active=null;
  return {
    start(){active?.controller.abort();const token={controller:new AbortController()};active=token;return token;},
    current(token){return active===token&&!token.controller.signal.aborted;},
    cancel(){active?.controller.abort();active=null;}
  };
}

export function createMemoryAI({fetchImpl=globalThis.fetch?.bind(globalThis),timeoutMs=55000}={}) {
  async function request(path,payload,{signal}={}) {
    const controller=new AbortController();let timedOut=false;
    const cancel=()=>controller.abort();
    if(signal?.aborted)throw new DOMException('Canceled','AbortError');
    signal?.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
    try {
      if(!fetchImpl)throw new MemoryAIError('unavailable','AI is unavailable. Try again in a moment.');
      const response=await fetchImpl('/api/ai/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
        credentials:'same-origin',cache:'no-store',body:JSON.stringify(payload),signal:controller.signal});
      // A fetch test adapter may ignore AbortSignal; never accept a late reply.
      if(controller.signal.aborted)throw new DOMException('Canceled','AbortError');
      let value;
      try{value=await response.json();}catch{throw new MemoryAIError('invalid_response','AI could not finish. Please try again.');}
      if(controller.signal.aborted)throw new DOMException('Canceled','AbortError');
      if(!response.ok){
        const code=value?.error?.code??'unavailable';
        const messages={not_configured:'AI is not connected yet.',rate_limited:'AI is busy. Please try again shortly.',
          busy:'AI is busy. Please try again shortly.',timeout:'AI took too long. Please try again.',
          authentication:'The AI connection needs a valid API key.',provider_limit:'AI is busy. Please try again shortly.',
          provider_quota:'AI is unavailable right now. Please try again later.',
          provider_credits:'AI is unavailable right now. Please try again later.',
          provider_spend_limit:'AI is unavailable right now. Please try again later.',
          refused:'AI could not generate this draft. You can write it yourself.'};
        throw new MemoryAIError(code,messages[code]??'AI could not finish. Please try again.');
      }
      const title=typeof value?.title==='string'?value.title.trim():'';
      const thought=typeof value?.thought==='string'?value.thought.trim():'';
      if(!title||title.length>100||(path==='fusion'&&(!thought||thought.length>1200)))
        throw new MemoryAIError('invalid_response','AI could not finish. Please try again.');
      return path==='fusion'?{title,thought}:{title};
    } catch(error) {
      if(signal?.aborted)throw new DOMException('Canceled','AbortError');
      if(timedOut)throw new MemoryAIError('timeout','AI took too long. Please try again.');
      if(error instanceof MemoryAIError)throw error;
      throw new MemoryAIError('unavailable','AI is unavailable. Please try again.');
    } finally {clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
  }
  return {
    title:(thought,options)=>request('title',{thought},options),
    fusion:(values,options)=>request('fusion',values,options)
  };
}
