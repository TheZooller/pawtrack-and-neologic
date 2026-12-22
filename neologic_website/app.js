// Клієнтські скрипти адаптивного веб-сайту ТОВ «Неолоджик»
// 1) Перемикання світлої та темної тем зі збереженням у localStorage
// 2) Мобільне бургер-меню для екранів <= 768 px
// 3) Клієнтська перевірка форми в браузері (без серверного надсилання)

(function () {
  const root = document.documentElement;
  const themeToggle = document.getElementById('themeToggle');
  const themeIcon = document.getElementById('themeIcon');
  const themeLabel = document.getElementById('themeLabel');

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      themeIcon.textContent = '[Д]';
      themeLabel.textContent = 'Світла тема';
    } else {
      themeIcon.textContent = '[Н]';
      themeLabel.textContent = 'Темна тема';
    }
  }

  const savedTheme = localStorage.getItem('neologic_theme') || 'light';
  applyTheme(savedTheme);

  themeToggle.addEventListener('click', () => {
    const current = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'light' ? 'dark' : 'light';
    applyTheme(next);
    localStorage.setItem('neologic_theme', next);
  });

  // Мобільне меню
  const burgerBtn = document.getElementById('burgerBtn');
  const mainNav = document.getElementById('mainNav');

  function setMenuOpen(isOpen) {
    mainNav.classList.toggle('open', isOpen);
    burgerBtn.classList.toggle('open', isOpen);
    burgerBtn.setAttribute('aria-expanded', String(isOpen));
  }

  burgerBtn.addEventListener('click', () => {
    const isOpen = !mainNav.classList.contains('open');
    setMenuOpen(isOpen);
  });

  mainNav.querySelectorAll('.nav-link').forEach((link) => {
    link.addEventListener('click', () => setMenuOpen(false));
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setMenuOpen(false);
  });

  // Клієнтська перевірка форми в браузері (без серверного бекенду)
  const contactForm = document.getElementById('contactForm');
  const inputName = document.getElementById('userName');
  const inputEmail = document.getElementById('userEmail');
  const inputMessage = document.getElementById('userMessage');
  const errName = document.getElementById('errName');
  const errEmail = document.getElementById('errEmail');
  const errMessage = document.getElementById('errMessage');
  const formStatus = document.getElementById('formStatus');

  function clearErrors() {
    [inputName, inputEmail, inputMessage].forEach((el) => el.classList.remove('input-invalid'));
    [errName, errEmail, errMessage].forEach((el) => (el.textContent = ''));
    formStatus.className = 'form-status';
    formStatus.textContent = '';
  }

  contactForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearErrors();

    const nameVal = inputName.value.trim();
    const emailVal = inputEmail.value.trim();
    const msgVal = inputMessage.value.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    let hasError = false;

    if (nameVal.length < 2) {
      errName.textContent = 'Введіть ім’я (щонайменше 2 символи).';
      inputName.classList.add('input-invalid');
      hasError = true;
    }

    if (!emailRegex.test(emailVal)) {
      errEmail.textContent = 'Некоректний формат email (приклад: client@domain.ua).';
      inputEmail.classList.add('input-invalid');
      hasError = true;
    }

    if (msgVal.length < 10) {
      errMessage.textContent = 'Опис завдання має містити щонайменше 10 символів.';
      inputMessage.classList.add('input-invalid');
      hasError = true;
    }

    if (hasError) {
      formStatus.className = 'form-status error';
      formStatus.textContent =
        'Перевірка форми в браузері не пройдена: виправте виділені поля.';
      return;
    }

    formStatus.className = 'form-status success';
    formStatus.textContent =
      'Перевірка форми в браузері пройдена успішно! Усі поля заповнено коректно (серверне надсилання у статичному прототипі не підключено).';
  });
})();
