(function () {
  try {
    var theme = localStorage.getItem('lifeline-theme');
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.dataset.theme = theme;
    }
  } catch (e) {}
})();
