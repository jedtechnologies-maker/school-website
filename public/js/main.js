// Main JS for homepage: slider, sticky nav, mobile menu, ticker, board carousel pause
(function(){
  // Helper to select
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));

  // HERO SLIDER
  const slider = $('#heroSlider');
  if(slider){
    const slides = $$('.slide');
    const prev = document.querySelector('.slider-controls .prev');
    const next = document.querySelector('.slider-controls .next');
    const dots = $('#sliderDots');
    const title = $('#slideTitle');
    const desc = $('#slideDesc');
    let idx = 0;
    let intervalId = null;

    function applySlide(i){
      slides.forEach((s,si)=>{
        s.style.transform = `translateX(${(si-i)*100}%)`;
        s.style.backgroundImage = `url(${s.dataset.image})`;
      });
      // caption from current
      const cur = slides[i];
      title.textContent = cur.dataset.title || title.textContent;
      desc.textContent = cur.dataset.desc || desc.textContent;
      // dots
      Array.from(dots.children).forEach((d,di)=>d.classList.toggle('active', di===i));
    }

    function nextSlide(){ idx = (idx+1) % slides.length; applySlide(idx); }
    function prevSlide(){ idx = (idx-1+slides.length) % slides.length; applySlide(idx); }

    // Build pagination
    slides.forEach((s,i)=>{ const b = document.createElement('button'); b.addEventListener('click', ()=>{ idx=i; applySlide(i); resetAuto(); }); dots.appendChild(b); });

    prev && prev.addEventListener('click', ()=>{ prevSlide(); resetAuto(); });
    next && next.addEventListener('click', ()=>{ nextSlide(); resetAuto(); });

    function startAuto(){ intervalId = setInterval(nextSlide, 5000); }
    function resetAuto(){ clearInterval(intervalId); startAuto(); }
    applySlide(0); startAuto();

    // Pause on hover
    slider.addEventListener('mouseenter', ()=> clearInterval(intervalId));
    slider.addEventListener('mouseleave', ()=> startAuto());
  }

  // Sticky header class toggle
  const header = $('#siteHeader');
  if(header){
    const offset = 20;
    window.addEventListener('scroll', ()=>{
      if(window.scrollY > offset) header.classList.add('scrolled'); else header.classList.remove('scrolled');
    });
  }

  // Mobile menu
  const hamburger = $('#hamburger');
  const mainNav = $('#mainNav');
  if(hamburger && mainNav){
    hamburger.setAttribute('aria-expanded','false');
    hamburger.addEventListener('click', ()=>{
      const open = mainNav.classList.toggle('open');
      hamburger.setAttribute('aria-expanded', String(open));
    });
    // Close menu when a nav link is clicked (mobile)
    mainNav.querySelectorAll('a').forEach(a=> a.addEventListener('click', ()=>{
      if(window.innerWidth <= 900 && mainNav.classList.contains('open')){
        mainNav.classList.remove('open');
        hamburger.setAttribute('aria-expanded','false');
      }
    }));
    // Ensure menu closes when resizing to desktop
    window.addEventListener('resize', ()=>{
      if(window.innerWidth > 900 && mainNav.classList.contains('open')){
        mainNav.classList.remove('open');
        hamburger.setAttribute('aria-expanded','false');
      }
    });
  }

  // News ticker simple scroll
  const ticker = $('#newsTicker');
  if(ticker){
    let pos = 0;
    function tick(){ pos -= 1; if(Math.abs(pos) > ticker.scrollWidth/2) pos = 0; ticker.style.transform = `translateX(${pos}px)`; requestAnimationFrame(tick); }
    // only run subtle transform if overflow
    requestAnimationFrame(tick);
  }

  // Board carousel: pause on hover
  const board = $('#boardCarousel');
  if(board){
    board.addEventListener('mouseenter', ()=>{
      const track = board.querySelector('.board-track');
      if(track) track.style.animationPlayState = 'paused';
    });
    board.addEventListener('mouseleave', ()=>{
      const track = board.querySelector('.board-track');
      if(track) track.style.animationPlayState = 'running';
    });
  }

  // Smooth scroll for internal anchors and quick-nav sticky behavior
  const quickNav = $('#quickNav');
  const quickLinks = quickNav ? Array.from(quickNav.querySelectorAll('a')) : [];
  const scrollLinks = Array.from(document.querySelectorAll('a[href^="#"], a[href*="/departments.html#"]'));

  function smoothScrollTo(targetEl){
    if(!targetEl) return;
    const top = targetEl.getBoundingClientRect().top + window.scrollY - (quickNav ? quickNav.offsetHeight + 10 : 80);
    window.scrollTo({top, behavior:'smooth'});
  }

  scrollLinks.forEach(a=>{
    a.addEventListener('click', (e)=>{
      const href = a.getAttribute('href');
      let id = null;
      if(href.startsWith('#')) id = href.substring(1);
      else if(href.indexOf('#')>-1) id = href.split('#')[1];
      if(id){
        const target = document.getElementById(id);
        if(target){ e.preventDefault(); smoothScrollTo(target); history.replaceState && history.replaceState(null,'', '#'+id); }
      }
    });
  });

  // Highlight active quick-nav link on scroll
  const sectionIds = quickLinks.map(l=> l.getAttribute('href').split('#')[1]);
  const sections = sectionIds.map(id=> document.getElementById(id)).filter(Boolean);
  function onScrollActive(){
    const y = window.scrollY + (quickNav ? quickNav.offsetHeight + 120 : 150);
    sections.forEach((sec, i)=>{
      const top = sec.offsetTop;
      const bottom = top + sec.offsetHeight;
      const link = quickLinks[i];
      if(y >= top && y < bottom) link && link.classList.add('active'); else link && link.classList.remove('active');
    });
    // sticky quickNav
    if(quickNav){
      const rect = quickNav.getBoundingClientRect();
      if(window.scrollY > (quickNav.offsetTop - 10)) quickNav.classList.add('sticky'); else quickNav.classList.remove('sticky');
    }
  }
  if(sections.length) window.addEventListener('scroll', onScrollActive); onScrollActive();

  // Countdown timer for admission deadline
  const countdownEl = document.getElementById('admissionCountdown');
  if(countdownEl){
    const deadline = new Date('2026-07-28T23:59:59');
    function updateCountdown(){
      const now = new Date();
      const ms = deadline - now;
      if(ms <= 0){
        countdownEl.textContent = 'Closed';
        return;
      }
      const days = Math.floor(ms / 86400000);
      const hours = Math.floor((ms % 86400000) / 3600000);
      const minutes = Math.floor((ms % 3600000) / 60000);
      const seconds = Math.floor((ms % 60000) / 1000);
      countdownEl.textContent = `${days.toString().padStart(2,'0')}d ${hours.toString().padStart(2,'0')}h ${minutes.toString().padStart(2,'0')}m ${seconds.toString().padStart(2,'0')}s`;
    }
    updateCountdown();
    setInterval(updateCountdown, 1000);
  }

  // Add to calendar buttons
  const calendarButtons = Array.from(document.querySelectorAll('.calendar-btn'));
  if(calendarButtons.length){
    calendarButtons.forEach(btn=> btn.addEventListener('click', ()=>{
      const title = btn.dataset.title || 'Campus Event';
      const start = btn.dataset.start || '';
      const end = btn.dataset.end || '';
      const location = btn.dataset.location || 'Northward Campus';
      const description = btn.dataset.description || '';
      const ics = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Northward School//NewsEvents//EN',
        'BEGIN:VEVENT',
        `SUMMARY:${title}`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
        `LOCATION:${location}`,
        `DESCRIPTION:${description}`,
        'END:VEVENT',
        'END:VCALENDAR'
      ].join('\r\n');
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${title.replace(/\s+/g,'_')}.ics`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }));
  }

  // Gallery filters
  const filterGroup = document.getElementById('galleryFilterGroup');
  if(filterGroup){
    const items = Array.from(document.querySelectorAll('.gallery-item'));
    filterGroup.addEventListener('click', e=>{
      const button = e.target.closest('.filter-btn');
      if(!button) return;
      filterGroup.querySelectorAll('.filter-btn').forEach(btn=> btn.classList.remove('active'));
      button.classList.add('active');
      const filter = button.dataset.filter;
      items.forEach(item=>{
        item.style.display = filter === 'all' || item.dataset.category === filter ? 'block' : 'none';
      });
    });
  }
})();
