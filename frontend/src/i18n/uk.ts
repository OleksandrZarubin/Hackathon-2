import type { I18nNamespace } from "./en";

const uk: I18nNamespace = {
  common: {
    loading: "Завантаження…",
    error: "Помилка",
    noData: "Немає даних",
    status: {
      ok: "OK",
      degraded: "Деградація",
      critical: "Критично",
      offline: "Офлайн",
    },
    severity: {
      info: "Інфо",
      warning: "Попередження",
      critical: "Критично",
    },
  },
  nav: {
    resident: "Статус громади",
    dispatcher: "Диспетчер",
    analytics: "Аналітика",
    events: "Журнал подій",
    demo: "Демо-панель",
  },
  resident: {
    title: "Статус енергопостачання громади",
    subtitle: "Поточний стан автономності ресурсів об'єктів",
    totalObjects: "Об'єктів",
    criticalAlerts: "Критичних",
    degraded: "Деградованих",
  },
  dispatcher: {
    title: "Диспетчерська панель",
    allObjects: "Всі об'єкти",
    autonomy: "Автономність",
    alerts: "Сповіщення",
  },
  analytics: {
    title: "Аналітика об'єкту",
    resources: "Ресурси",
    timeseries: "Часові ряди",
    level: "Рівень",
    capacity: "Ємність",
  },
  events: {
    title: "Журнал подій",
    code: "Код",
    object: "Об'єкт",
    severity: "Серйозність",
    raised: "Виникло",
    resolved: "Вирішено",
    decision: "Рішення",
    noEvents: "Подій не зафіксовано.",
  },
  demo: {
    title: "Демо-панель управління",
    scenario: "Сценарій",
    start: "Старт",
    stop: "Стоп",
    reset: "Скинути",
    step: "Крок",
    simTime: "Час симуляції",
    realTime: "Реальний час",
    running: "Запущено",
    stopped: "Зупинено",
  },
};

export default uk;
