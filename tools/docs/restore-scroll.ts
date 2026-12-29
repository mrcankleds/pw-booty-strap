/** Where the browser keeps how far down each page was, until its tab is closed. */
const KEY = `'scroll:' + location.pathname`;

/**
 * Keeps a refreshed page where it was. A browser draws the top of the page first and jumps down
 * after that, so Maskman would appear for a moment. This hides the page until it is in its place. It
 * runs before anything is drawn. Storage may be blocked, and then the browser does what it always did.
 */
export const RESTORE_SCROLL_SCRIPT = `try{
addEventListener('pagehide',()=>{try{sessionStorage.setItem(${KEY},scrollY)}catch{}});
const top=Number(sessionStorage.getItem(${KEY}));
if(top>0&&performance.getEntriesByType('navigation')[0]?.type==='reload'){
const page=document.documentElement;
page.style.visibility='hidden';
addEventListener('DOMContentLoaded',()=>{scrollTo({top,behavior:'instant'});page.style.visibility=''});
}}catch{}`;
