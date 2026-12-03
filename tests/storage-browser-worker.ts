import { openSaveStore } from '../src/storage';
import { fixtureOptions,requestFor,SAVE_ID,START_WALL } from './storage-scenario';

self.addEventListener('message',()=>{
  void (async ()=>{
    const db = await openSaveStore(fixtureOptions);
    try {
      const row=await db.acceptCommand(SAVE_ID,requestFor('worker-intent',START_WALL+8));
      self.postMessage({ok:true,sequence:row.data.commandSequence});
    } finally {db.close();}
  })().catch(e=>self.postMessage({ok:false,reason:String(e)}));
});
