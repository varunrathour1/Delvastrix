// Mobile menu
const menuToggle = document.getElementById('menu-toggle');
const mobileMenu = document.getElementById('mobile-menu');

function setMenu(open) {
  mobileMenu.classList.toggle('hidden', !open);
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.querySelector('.material-symbols-outlined').textContent = open ? 'close' : 'menu';
}

menuToggle.addEventListener('click', () => {
  setMenu(mobileMenu.classList.contains('hidden'));
});

mobileMenu.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => setMenu(false));
});

// Scroll reveal: fades sections in as they enter the screen
(function () {
  const items = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  items.forEach((el) => io.observe(el));
})();

// 3D tilt on cards (mouse only; skipped for touch and reduced-motion users)
(function () {
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canHover || reduce) return;
  document.querySelectorAll('.tilt').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      card.style.setProperty('--ry', ((px - 0.5) * 12).toFixed(2) + 'deg');
      card.style.setProperty('--rx', ((0.5 - py) * 10).toFixed(2) + 'deg');
      card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      card.classList.add('is-tilting');
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
      card.classList.remove('is-tilting');
    });
  });
})();

// Featured products: category filter tabs + quick-enquire buttons
(function () {
  const filters = document.querySelectorAll('#product-filters .filter-btn');
  const cards = document.querySelectorAll('#featured-grid .product-card');
  const activeCls = ['bg-primary-container', 'text-on-primary'];
  const idleCls = ['bg-surface-container-lowest', 'text-on-surface-variant', 'border', 'border-outline-variant/50'];

  filters.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.filter;
      filters.forEach((b) => {
        const on = b === btn;
        b.setAttribute('aria-selected', String(on));
        b.classList.toggle('active', on);
        activeCls.forEach((c) => b.classList.toggle(c, on));
        idleCls.forEach((c) => b.classList.toggle(c, !on));
      });
      cards.forEach((card) => {
        card.classList.toggle('hidden', target !== 'all' && card.dataset.category !== target);
      });
    });
  });

  document.querySelectorAll('.enquire-product').forEach((btn) => {
    btn.addEventListener('click', () => {
      const interest = document.getElementById('enquiry-interest');
      const message = document.getElementById('enquiry-message');
      const contact = document.getElementById('contact');
      if (interest && btn.dataset.category) interest.value = btn.dataset.category;
      if (message && btn.dataset.product) {
        message.value = `I would like to enquire about ${btn.dataset.product}.`;
      }
      if (contact) contact.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (message) setTimeout(() => message.focus(), 450);
    });
  });
})();

// "View in 3D" on product cards: jump to the 3D studio and load that product
document.querySelectorAll('.view-3d').forEach((btn) => {
  btn.addEventListener('click', () => {
    const studio = document.getElementById('studio');
    if (studio) studio.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.dispatchEvent(new CustomEvent('studio:select', { detail: btn.dataset.model }));
  });
});

// Distributorship CTA: preselect the interest and prefill a starter message
document.querySelectorAll('.partner-cta').forEach((btn) => {
  btn.addEventListener('click', () => {
    const interest = document.getElementById('enquiry-interest');
    const message = document.getElementById('enquiry-message');
    if (interest && btn.dataset.interest) interest.value = btn.dataset.interest;
    if (message && !message.value) {
      message.value = 'I am interested in becoming a Delvastrix distributor.\nTerritory / city: \nSegments of interest: ';
    }
    if (message) setTimeout(() => message.focus(), 600);
  });
});

// Enquiry form (front-end only: shows a confirmation, does not send email yet)
const enquiryForm = document.getElementById('enquiry-form');
const formStatus = document.getElementById('form-status');

enquiryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = enquiryForm.elements['name'].value.trim();
  formStatus.textContent = `Thank you, ${name}. Our team will contact you soon.`;
  enquiryForm.reset();
});
