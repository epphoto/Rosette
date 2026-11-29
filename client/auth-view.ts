import { api, brand, busyForm, esc, icon } from './ui.ts'
export function authView(root:HTMLElement,done:()=>void){
  const mode=new URLSearchParams(location.search).has('reset')?'reset':new URLSearchParams(location.search).has('confirm')?'confirm':location.hash==='#signin'?'signin':location.hash==='#forgot'?'forgot':'signup'
  const signup=mode==='signup',signin=mode==='signin',forgot=mode==='forgot',reset=mode==='reset'
  const title=signup?'Create your workspace':signin?'Welcome back':forgot?'Reset your password':reset?'Set a new password':'Confirm your account'
  const sub=signup?'A private studio for your footage, projects, and client galleries.':signin?'Sign in to your creative workspace.':forgot?'Enter your email to receive a password reset link.':reset?'Choose a new password for your workspace.':'Finish verifying your email to open your workspace.'
  root.innerHTML='<div class="auth-shell"><div class="auth-left"><header class="auth-header"><a class="brand-link" href="/">'+brand()+'</a><span class="smallnav">'+(signup?'Have an account? <a href="#signin">Sign in</a>':signin?'New here? <a href="#signup">Sign up</a>':'<a href="/#signin">Sign in</a>')+'</span></header><main class="auth-main"><div class="eyebrow"><i></i> CREATOR WORKSPACE</div><h1>'+title+'</h1><p class="auth-sub">'+sub+'</p><form class="form auth-form">'+
    (signup?'<label>Business name<input required maxlength="100" name="name" autocomplete="organization" placeholder="Your studio name"></label>':'')+
    ((signup||signin||forgot)?'<label>Email address<input required type="email" name="email" autocomplete="email" placeholder="you@studio.com"></label>':'')+
    ((signup||signin||reset)?'<label><span class="labelrow">Password '+(signin?'<a href="#forgot">Forgot password?</a>':'')+'</span><span class="password"><input name="password" required type="password" minlength="'+(signin?1:10)+'" maxlength="128" autocomplete="'+(signin?'current-password':'new-password')+'" placeholder="'+(signin?'Enter your password':'At least 10 characters')+'"><button type="button" data-eye class="icon" aria-label="Show password">'+icon('eye')+'</button></span></label>':'')+
    '<div class="form-error" role="alert"></div><button type="submit" class="primary big">'+(signup?'Create workspace':signin?'Sign in':forgot?'Send reset link':reset?'Save password':'Confirm email')+'</button></form></main><footer class="auth-foot">'+icon('lock',15)+' Private by default <span></span> Creator-controlled sharing</footer></div><aside class="auth-art"><img src="/coast.jpg" alt="Vintage coupe following the California coastline at sunset"><div class="art-top"><span class="frame-label">'+icon('film',15)+' GALLERY PREVIEW</span></div><div class="art-bottom"><div class="eyebrow light"><i></i> WESTWARD STUDIO</div><h2>Pacific Coast Run</h2><p>California coast <span>·</span> Motion study</p><a class="art-link" href="/g/sample">'+icon('play',16)+' View sample gallery</a></div></aside></div>'
  const form=root.querySelector('form')!
  root.querySelector('[data-eye]')?.addEventListener('click',e=>{const p=form.querySelector<HTMLInputElement>('[name=password]')!;p.type=p.type==='password'?'text':'password';(e.currentTarget as HTMLElement).setAttribute('aria-label',p.type==='text'?'Hide password':'Show password')})
  busyForm(form,async()=>{
    const data=Object.fromEntries(new FormData(form))
    const q=new URLSearchParams(location.search)
    const res=await api('auth/'+mode,'POST',{...data,token:q.get(mode)||''})
    if(res.message||reset){form.innerHTML='<div class="notice" role="status">'+icon('check')+'<span>'+esc(res.message||'Password saved. Sign in with your new password.')+'</span></div><a class="secondary" href="/#signin">Back to sign in</a>';return}
    history.replaceState(null,'','/');done()
  })
}
