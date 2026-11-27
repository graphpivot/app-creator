import {chromium,type Browser} from 'playwright';
import {sandboxPageVerified} from './sandbox-status.ts';
// Use full Chromium (new headless), because the browser's internal status UI
// is not provided reliably by the separate headless-shell executable.
export async function launchVerifiedChromium():Promise<Browser> {
  if(process.platform!=='linux'||process.getuid?.()===0)throw Error('Chromium-Sandbox erfordert Linux und Non-Root.');
  const browser=await chromium.launch({channel:'chromium',headless:true,chromiumSandbox:true,timeout:20000,args:['--lang=en-US']});
  try {
    const context=await browser.newContext();
    try {
      const page=await context.newPage();
      await page.goto('chrome://sandbox/',{timeout:8000});
      await page.waitForFunction(()=>document.body?.innerText.includes('Seccomp-BPF'),{},{timeout:5000});
      const status=await page.locator('body').innerText({timeout:5000});
      if(!sandboxPageVerified(status))throw Error('Chromium meldet keine verifizierte Namespace-/Seccomp-Sandbox.');
      const testPage=await context.newPage();
      await testPage.setContent('<main id="probe">HAF sandbox</main>',{timeout:3000});
      if(await testPage.locator('#probe').textContent({timeout:3000})!=='HAF sandbox')throw Error('Renderer-Selbsttest fehlgeschlagen.');
    }finally{await context.close();}
    return browser;
  }catch(e){await browser.close().catch(()=>{});throw e;}
}
