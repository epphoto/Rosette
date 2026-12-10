import { api, brand, busyForm, esc, icon } from './ui.ts'
// forced: 'signin' when a signed-out visitor (often one whose session expired) opens a page inside the studio. They get
// the sign-in form, not signup, and land back on that page afterwards.
export function authView(root:HTMLElement,done:()=>void,forced?:'signin'){
  const mode=forced||(new URLSearchParams(location.search).has('reset')?'reset':new URLSearchParams(location.search).has('confirm')?'confirm':location.hash==='#signin'?'signin':location.hash==='#forgot'?'forgot':'signup')
  const signup=mode==='signup',signin=mode==='signin',forgot=mode==='forgot',reset=mode==='reset'
  const title=signup?'Create your workspace':signin?'Welcome back':forgot?'Reset your password':reset?'Set a new password':'Confirm your account'
  const sub=signup?'Storage, client galleries and client tracking for videographers and photographers.':forced?'You’re signed out. Sign in to pick up where you left off.':signin?'Sign in to your creative workspace.':forgot?'Enter your email to receive a password reset link.':reset?'Choose a new password for your workspace.':'Finish verifying your email to open your workspace.'
  const busy=signup?'Creating workspace…':signin?'Signing in…':forgot?'Sending link…':reset?'Saving…':'Confirming…'
  const newPassword=signup||reset
  // Sign-up uses the art panel to answer "what do I get, and what does it cost?" right beside the form.
  const art=signup
    ?'<aside class="auth-art auth-art-signup"><img src="/porsche.jpg" alt=""><div class="art-bottom"><h2>What you get</h2><ul class="art-list"><li>'+icon('drive',18)+'Private cloud storage for every shoot, with uploads that resume</li><li>'+icon('layers',18)+'Client galleries with your logo, colors and download controls</li><li>'+icon('users',18)+'Clients, bookings and follow-ups next to each project</li></ul><p class="art-free">'+icon('check',16)+'Free to start · No card needed</p></div></aside>'
    :'<aside class="auth-art"><img src="/porsche.jpg" alt="Red 1979 Porsche 930 Turbo parked on a glossy studio floor under chandeliers"><div class="art-top"><span class="frame-label">'+icon('film',15)+' Gallery preview</span></div><div class="art-bottom"><span class="art-studio">LL Media NY</span><h2>1979 Porsche 930 Turbo</h2></div></aside>'
  root.innerHTML='<div class="auth-shell"><div class="auth-left"><header class="auth-header"><a class="brand-link" href="/">'+brand()+'</a><span class="smallnav">'+(signup?'Have an account? <a href="#signin">Sign in</a>':signin?'New here? <a href="#signup">Create your workspace</a>':'<a href="/#signin">Sign in</a>')+'</span></header><main class="auth-main"><h1>'+title+'</h1><p class="auth-sub">'+sub+'</p><form class="form auth-form">'+
    (signup?'<label>Studio or your name <small>Shown on your client galleries. You can change it later.</small><input required maxlength="100" name="name" autocomplete="organization" placeholder="e.g. Westward Studio or Jamie Lee" data-error="Add your studio or your own name."></label>':'')+
    ((signup||signin||forgot)?'<label>Email address<input required type="email" name="email" autocomplete="email" placeholder="you@studio.com" pattern="[^@\\s]+@[^@\\s]+\\.[^@\\s]+" data-error-format="Check the email address, e.g. you@studio.com."></label>':'')+
    ((signup||signin||reset)?'<label><span class="labelrow">Password '+(signin?'<a href="#forgot">Forgot password?</a>':'')+'</span><span class="password"><input name="password" required type="password" minlength="'+(signin?1:10)+'" maxlength="128" autocomplete="'+(signin?'current-password':'new-password')+'" placeholder="'+(signin?'Enter your password':'Choose a password')+'"'+(newPassword?' aria-describedby="pw-hint"':'')+'><button type="button" data-eye class="icon" aria-label="Show password">'+icon('eye')+'</button></span>'+(newPassword?'<small class="field-hint" id="pw-hint">At least 10 characters</small>':'')+'</label>':'')+
    '<div class="form-error" role="alert"></div><button type="submit" class="primary big" data-busy="'+busy+'">'+(signup?'Create your workspace':signin?'Sign in':forgot?'Send reset link':reset?'Save password':'Confirm email')+'</button>'+
    (signup?'<p class="auth-after">Free to start · No card needed. We’ll email you a link to confirm your address.</p>':'')+'</form></main><footer class="auth-foot">'+icon('lock',15)+'<span>Private by default</span><span>Creator-controlled sharing</span></footer></div>'+art+'</div>'
  document.title=title+' · Rosette'
  const form=root.querySelector('form')!
  root.querySelector('[data-eye]')?.addEventListener('click',e=>{const p=form.querySelector<HTMLInputElement>('[name=password]')!;p.type=p.type==='password'?'text':'password';(e.currentTarget as HTMLElement).setAttribute('aria-label',p.type==='text'?'Hide password':'Show password')})
  // Desktop: start typing straight away. Touch screens skip this so the keyboard doesn't jump up uninvited.
  if(matchMedia('(pointer:fine)').matches)setTimeout(()=>form.querySelector<HTMLInputElement>('input')?.focus({preventScroll:true}),0)
  busyForm(form,async()=>{
    const data=Object.fromEntries(new FormData(form))
    const q=new URLSearchParams(location.search)
    const res=await api('auth/'+mode,'POST',{...data,token:q.get(mode)||''})
    if(res.message||reset){form.innerHTML='<div class="notice" role="status">'+icon('check')+'<span>'+esc(res.message||'Password saved. Sign in with your new password.')+'</span></div><a class="secondary" href="/#signin">Back to sign in</a>';return}
    history.replaceState(null,'','/'+(forced?location.hash:''));done()
  })
}
