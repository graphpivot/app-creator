import {launchVerifiedChromium} from './chromium-sandbox.ts';
try{const browser=await launchVerifiedChromium();await browser.close();console.log('Chromium-Sandbox verifiziert');}catch(e){console.error(String(e).slice(0,2000));process.exitCode=1;}
