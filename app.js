(() => {
  "use strict";

  const state = {
    user: null,
    tasks: [],
    stats: null,
    reminders: [],
    rescue: [],
    filter: "all",
    search: "",
    deleteId: null,
    chartWeek: null,
    chartPriority: null,
    chartAnalyticsWeek: null,
    chartAnalyticsPriority: null,
    authMode: "login",
  };
  const byId = (id) => document.getElementById(id);
  const api = async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
    return result;
  };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const localDate = (value) => value ? new Date(value) : null;
  const dateLabel = (value) => {
    if (!value) return "No deadline";
    const date = localDate(value);
    if (!date || Number.isNaN(date.getTime())) return "Date not set";
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const timeLabel = (value) => {
    const date = localDate(value);
    return date && !Number.isNaN(date.getTime())
      ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
      : "";
  };
  const dateTimeLocal = (value) => {
    const date = localDate(value);
    if (!date || Number.isNaN(date.getTime())) return "";
    const pad = (part) => String(part).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };
  const durationLabel = (minutes) => {
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    if (hours && remainder) return `${hours}h ${remainder}m`;
    if (hours) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
    return `${minutes} min`;
  };
  const toast = (message, type = "success") => {
    const item = document.createElement("div");
    item.className = `toast ${type}`;
    item.setAttribute("role", type === "error" ? "alert" : "status");
    item.textContent = message;
    byId("toast-region").append(item);
    window.setTimeout(() => item.remove(), 4200);
  };
  const showError = (element, message) => {
    element.textContent = message;
    element.classList.remove("hidden");
  };
  const hideError = (element) => {
    element.textContent = "";
    element.classList.add("hidden");
  };
  const openModal = (id) => {
    byId(id).classList.remove("hidden");
    document.body.style.overflow = "hidden";
  };
  const closeModals = () => {
    document.querySelectorAll(".modal-backdrop").forEach((modal) => modal.classList.add("hidden"));
    document.body.style.overflow = "";
  };
  const categoryIcon = (category) => ({
    Exam: ["exam", "✦"],
    Assignment: ["assignment", "▤"],
    Revision: ["revision", "↻"],
    Study: ["", "⌁"],
  })[category] || ["", "⌁"];
  const isOverdue = (deadline) => deadline && new Date(deadline).getTime() < Date.now();

  function taskMarkup(task, compact = false) {
    const [iconClass, icon] = categoryIcon(task.category);
    const due = task.deadline ? dateLabel(task.deadline) : "No deadline";
    const overdue = task.status === "pending" && isOverdue(task.deadline);
    const completed = task.status === "completed";
    return `<article class="focus-task ${completed ? "task-completed" : ""}" data-task-id="${task.id}">
      <button class="task-toggle ${completed ? "is-complete" : ""}" data-action="toggle-task" data-id="${task.id}" aria-label="${completed ? "Mark incomplete" : "Mark complete"}">${completed ? "✓" : ""}</button>
      <span class="task-category-icon ${iconClass}">${icon}</span>
      <div class="task-main"><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(task.subject)} · ${escapeHtml(task.category)} · ${durationLabel(task.estimated_minutes)}</small></div>
      <div class="task-meta">${!compact ? `<span class="task-due ${overdue ? "overdue" : ""}">${overdue ? "Overdue · " : ""}${due}</span>` : ""}
        <span class="priority-pill ${task.priority.toLowerCase()}">${escapeHtml(task.priority)}</span>
        <div class="task-actions"><button class="task-action" data-action="edit-task" data-id="${task.id}" aria-label="Edit ${escapeHtml(task.title)}" title="Edit task">✎</button><button class="task-action delete" data-action="delete-task" data-id="${task.id}" aria-label="Delete ${escapeHtml(task.title)}" title="Delete task">×</button></div>
      </div>
    </article>`;
  }

  function currentFocusTasks() {
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const todayEnd = todayStart + 24 * 60 * 60 * 1000;
    const pending = state.tasks.filter((task) => task.status === "pending");
    const plannedToday = pending.filter((task) => {
      if (!task.planned_start) return false;
      const start = new Date(task.planned_start).getTime();
      return start >= todayStart && start < todayEnd;
    }).sort((a, b) => a.planned_start.localeCompare(b.planned_start));
    if (plannedToday.length) return plannedToday.slice(0, 5);
    return pending.sort((a, b) => {
      if (!a.deadline) return b.deadline ? 1 : 0;
      if (!b.deadline) return -1;
      return a.deadline.localeCompare(b.deadline);
    }).slice(0, 5);
  }

  function renderTasks() {
    const focus = currentFocusTasks();
    byId("dashboard-task-list").innerHTML = focus.map((task) => taskMarkup(task, true)).join("");
    byId("dashboard-empty").classList.toggle("hidden", state.tasks.length > 0);
    byId("dashboard-task-list").classList.toggle("hidden", state.tasks.length === 0);
    byId("nav-task-count").textContent = String(state.tasks.filter((task) => task.status === "pending").length);

    const filtered = state.tasks.filter((task) => {
      const statusMatches = state.filter === "all" || task.status === state.filter;
      const query = state.search.toLowerCase();
      const textMatches = !query || `${task.title} ${task.subject} ${task.category}`.toLowerCase().includes(query);
      return statusMatches && textMatches;
    });
    byId("all-task-list").innerHTML = filtered.map((task) => taskMarkup(task)).join("");
    byId("tasks-empty").classList.toggle("hidden", filtered.length > 0);
    byId("all-task-list").classList.toggle("hidden", filtered.length === 0);
  }

  function chartOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: "#302d48", padding: 10, cornerRadius: 8 } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: "#a0a1af", font: { family: "DM Sans", size: 9 } } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: "#f0eff5", drawTicks: false }, ticks: { precision: 0, stepSize: 1, color: "#a0a1af", font: { family: "DM Sans", size: 9 }, padding: 8 } },
      },
    };
  }

  function updateCharts() {
    if (!state.stats || typeof Chart === "undefined") return;
    const { weekly_labels: labels, weekly_completed: completed, priority_counts: counts } = state.stats;
    const weeklyData = {
      labels,
      datasets: [{ data: completed, backgroundColor: "#8062e0", hoverBackgroundColor: "#6f51d3", borderRadius: 6, maxBarThickness: 25 }],
    };
    const priorityData = {
      labels: ["High", "Medium", "Low"],
      datasets: [{ data: [counts.High, counts.Medium, counts.Low], backgroundColor: ["#8a6ce7", "#8fc5ef", "#8bd1b5"], borderWidth: 0, hoverOffset: 4 }],
    };
    const barOptions = chartOptions();
    barOptions.scales.y.suggestedMax = Math.max(3, ...completed) + 1;
    if (!state.chartWeek) {
      state.chartWeek = new Chart(byId("weekly-chart"), { type: "bar", data: weeklyData, options: barOptions });
    } else {
      state.chartWeek.data = weeklyData;
      state.chartWeek.options = barOptions;
      state.chartWeek.update();
    }
    if (!state.chartAnalyticsWeek) {
      const analyticsOptions = chartOptions();
      analyticsOptions.scales.y.suggestedMax = Math.max(3, ...completed) + 1;
      state.chartAnalyticsWeek = new Chart(byId("analytics-weekly-chart"), { type: "bar", data: weeklyData, options: analyticsOptions });
    } else {
      state.chartAnalyticsWeek.data = weeklyData;
      state.chartAnalyticsWeek.update();
    }
    const doughnutOptions = { responsive: true, maintainAspectRatio: false, cutout: "75%", plugins: { legend: { display: false }, tooltip: { backgroundColor: "#302d48", padding: 9, cornerRadius: 8 } } };
    if (!state.chartPriority) {
      state.chartPriority = new Chart(byId("priority-chart"), { type: "doughnut", data: priorityData, options: doughnutOptions });
    } else {
      state.chartPriority.data = priorityData;
      state.chartPriority.update();
    }
    if (!state.chartAnalyticsPriority) {
      state.chartAnalyticsPriority = new Chart(byId("analytics-priority-chart"), { type: "doughnut", data: priorityData, options: doughnutOptions });
    } else {
      state.chartAnalyticsPriority.data = priorityData;
      state.chartAnalyticsPriority.update();
    }
  }

  function renderStats() {
    const stats = state.stats;
    if (!stats) return;
    byId("stat-total").textContent = stats.total;
    byId("stat-completed").textContent = stats.completed;
    byId("stat-upcoming").textContent = stats.due_soon;
    byId("stat-overdue").textContent = stats.overdue;
    byId("stat-rate").textContent = `${stats.completion_rate}% completion rate`;
    byId("weekly-total").textContent = stats.weekly_completed.reduce((sum, item) => sum + item, 0);
    byId("priority-total").textContent = stats.pending;
    byId("priority-high").textContent = stats.priority_counts.High;
    byId("priority-medium").textContent = stats.priority_counts.Medium;
    byId("priority-low").textContent = stats.priority_counts.Low;
    byId("analytics-rate").textContent = stats.completion_rate;
    byId("analytics-hours").textContent = (stats.focus_minutes / 60).toFixed(1);
    byId("analytics-completed").textContent = stats.completed;
    byId("analytics-high").textContent = stats.priority_counts.High;
    byId("analytics-medium").textContent = stats.priority_counts.Medium;
    byId("analytics-low").textContent = stats.priority_counts.Low;
    updateCharts();
  }

  function renderReminders() {
    const active = state.reminders.filter((reminder) => !sessionStorage.getItem(`dismiss-reminder-${reminder.id}-${reminder.deadline}`));
    const banner = byId("reminder-banner");
    banner.classList.toggle("hidden", active.length === 0);
    byId("notification-dot").classList.toggle("hidden", active.length === 0);
    if (active.length) {
      const overdue = active.filter((reminder) => reminder.reminder_state === "overdue");
      byId("reminder-title").textContent = overdue.length
        ? `${overdue.length} task${overdue.length === 1 ? "" : "s"} past the deadline`
        : `${active.length} deadline${active.length === 1 ? "" : "s"} coming up soon`;
      byId("reminder-copy").textContent = overdue.length
        ? `${overdue[0].title} needs a new plan. Check your tasks or try Deadline Rescue.`
        : `${active[0].title} is due ${dateLabel(active[0].deadline)}. Take a moment to plan ahead.`;
    }
  }

  function renderRescue() {
    const area = byId("rescue-content");
    const list = byId("rescue-list");
    list.innerHTML = "";
    if (!state.rescue.length) {
      area.innerHTML = "<span class=\"rescue-empty-icon\">✓</span><div><strong>You're right on track.</strong><p>No missed planned sessions. Keep that steady rhythm going.</p></div>";
      return;
    }
    const schedulable = state.rescue.filter((item) => item.start);
    area.innerHTML = `<span class="rescue-empty-icon">↻</span><div><strong>${state.rescue.length} missed session${state.rescue.length === 1 ? "" : "s"} found</strong><p>We ranked these by deadline, task type, and estimated time. Review and apply a suggested slot.</p></div>`;
    list.innerHTML = state.rescue.map((item) => `<div class="rescue-item">
      <span class="task-category-icon ${categoryIcon(item.category)[0]}">↻</span>
      <div class="rescue-item-main"><strong>${escapeHtml(item.title)}</strong><small>${item.start ? `${dateLabel(item.start)} · ${timeLabel(item.start)} – ${timeLabel(item.end)} · ${durationLabel(item.estimated_minutes)}` : escapeHtml(item.reason)}</small></div>
      ${item.start ? `<button class="rescue-apply" data-action="apply-rescue" data-id="${item.id}">Apply slot</button>` : '<span class="priority-pill high">Needs attention</span>'}
    </div>`).join("");
    if (!schedulable.length) area.setAttribute("aria-label", "Missed tasks need manual attention");
  }

  function renderTimetable() {
    const planned = state.tasks.filter((task) => task.status === "pending" && task.planned_start && task.planned_end)
      .sort((a, b) => a.planned_start.localeCompare(b.planned_start));
    const grouped = new Map();
    planned.forEach((task) => {
      const day = task.planned_start.slice(0, 10);
      if (!grouped.has(day)) grouped.set(day, []);
      grouped.get(day).push(task);
    });
    const days = [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    byId("timetable-content").innerHTML = days.map(([day, tasks]) => {
      const date = new Date(`${day}T12:00:00`);
      const heading = date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
      return `<section class="day-schedule"><div class="day-heading"><strong>${heading}</strong><span>${tasks.length} session${tasks.length === 1 ? "" : "s"}</span></div>
        ${tasks.map((task) => `<div class="schedule-slot"><span class="schedule-time">${timeLabel(task.planned_start)} – ${timeLabel(task.planned_end)}</span><i class="schedule-line"></i><div class="schedule-block"><span class="schedule-priority priority-pill ${task.priority.toLowerCase()}">${escapeHtml(task.priority)}</span><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(task.subject)} · ${durationLabel(task.estimated_minutes)}</small></div></div>`).join("")}</section>`;
    }).join("");
    byId("timetable-empty").classList.toggle("hidden", days.length > 0);
  }

  function renderDate() {
    const now = new Date();
    byId("today-label").textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }).toUpperCase();
    const hour = now.getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    document.querySelector("#view-dashboard .welcome-row h1").innerHTML = `${greeting}, <span id="welcome-name">${escapeHtml(state.user.name.split(" ")[0])}</span> <span class="wave">✦</span>`;
  }

  function renderUser() {
    const name = state.user.name;
    const initial = name.trim().charAt(0).toUpperCase();
    byId("sidebar-user-name").textContent = name;
    byId("user-avatar").textContent = initial;
    byId("topbar-avatar").textContent = initial;
    document.title = `StudySync — ${name}'s study space`;
    renderDate();
  }

  function setView(view) {
    const known = ["dashboard", "tasks", "timetable", "analytics", "assistant"].includes(view) ? view : "dashboard";
    document.querySelectorAll(".page-view").forEach((page) => page.classList.toggle("hidden", page.id !== `view-${known}`));
    document.querySelectorAll(".nav-item[data-view]").forEach((item) => item.classList.toggle("active", item.dataset.view === known));
    const labels = { dashboard: "Overview", tasks: "My tasks", timetable: "Timetable", analytics: "Analytics", assistant: "AI study buddy" };
    byId("breadcrumb-current").textContent = labels[known];
    if (known === "analytics") updateCharts();
    if (known === "timetable") renderTimetable();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function refreshAll() {
    const [taskResult, statsResult, reminderResult, rescueResult] = await Promise.all([
      api("/api/tasks"), api("/api/stats"), api("/api/reminders"), api("/api/rescue"),
    ]);
    state.tasks = taskResult.tasks;
    state.stats = statsResult;
    state.reminders = reminderResult.reminders;
    state.rescue = rescueResult.recommendations;
    renderTasks();
    renderStats();
    renderReminders();
    renderRescue();
    renderTimetable();
  }

  async function getAssistantStatus() {
    try {
      const result = await api("/api/assistant/status");
      const status = document.querySelector(".ai-status");
      const availability = document.querySelector(".chat-availability");
      if (result.configured) {
        status.innerHTML = "<i></i> AI provider connected";
        availability.innerHTML = "<i></i> Ready to help";
      } else {
        status.innerHTML = "<i></i> AI provider not configured";
        availability.innerHTML = "<i></i> Setup required";
        status.classList.add("ai-not-configured");
        availability.classList.add("ai-not-configured");
      }
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function showApp(user) {
    state.user = user;
    byId("landing-view").classList.add("hidden");
    byId("app-view").classList.remove("hidden");
    closeModals();
    renderUser();
    setView("dashboard");
    refreshAll().catch((error) => toast(error.message, "error"));
    getAssistantStatus();
  }

  function showLanding() {
    state.user = null;
    byId("app-view").classList.add("hidden");
    byId("landing-view").classList.remove("hidden");
    closeModals();
    document.title = "StudySync — Study Smarter, Manage Better";
  }

  function openAuth(mode = "login") {
    state.authMode = mode === "register" ? "register" : "login";
    const registering = state.authMode === "register";
    byId("auth-title").textContent = registering ? "Create your account" : "Welcome back";
    byId("auth-subtitle").textContent = registering ? "A better study rhythm starts here." : "A little structure goes a long way.";
    byId("auth-name-wrap").classList.toggle("hidden", !registering);
    byId("auth-name").required = registering;
    byId("auth-password").autocomplete = registering ? "new-password" : "current-password";
    byId("auth-submit").innerHTML = registering ? "Create my account <span>→</span>" : "Log in <span>→</span>";
    byId("auth-switch-copy").textContent = registering ? "Already have an account?" : "New to StudySync?";
    byId("auth-switch").textContent = registering ? "Log in" : "Create an account";
    hideError(byId("auth-error"));
    openModal("auth-modal");
    window.setTimeout(() => (registering ? byId("auth-name") : byId("auth-email")).focus(), 30);
  }

  function openTask(task = null) {
    hideError(byId("task-error"));
    byId("task-form").reset();
    byId("task-id").value = task ? task.id : "";
    byId("task-modal-title").textContent = task ? "Edit your task" : "Add a task";
    byId("task-submit").innerHTML = task ? "Save changes <span>→</span>" : "Save task <span>→</span>";
    if (task) {
      byId("task-title").value = task.title;
      byId("task-subject").value = task.subject;
      byId("task-category").value = task.category;
      byId("task-priority").value = task.priority;
      byId("task-duration").value = String(task.estimated_minutes);
      if (![...byId("task-duration").options].some((option) => option.value === String(task.estimated_minutes))) {
        const option = new Option(durationLabel(task.estimated_minutes), String(task.estimated_minutes));
        byId("task-duration").add(option);
        byId("task-duration").value = String(task.estimated_minutes);
      }
      byId("task-deadline").value = dateTimeLocal(task.deadline);
      byId("task-notes").value = task.notes || "";
    }
    openModal("task-modal");
    window.setTimeout(() => byId("task-title").focus(), 30);
  }

  async function handleAuth(event) {
    event.preventDefault();
    hideError(byId("auth-error"));
    const endpoint = state.authMode === "register" ? "/api/register" : "/api/login";
    const payload = {
      email: byId("auth-email").value.trim(),
      password: byId("auth-password").value,
    };
    if (state.authMode === "register") payload.name = byId("auth-name").value.trim();
    byId("auth-submit").disabled = true;
    try {
      const result = await api(endpoint, { method: "POST", body: JSON.stringify(payload) });
      showApp(result.user);
      toast(state.authMode === "register" ? "Your study space is ready. Let's make a plan!" : "Welcome back. Your study space is ready.");
    } catch (error) {
      showError(byId("auth-error"), error.message);
    } finally {
      byId("auth-submit").disabled = false;
    }
  }

  async function handleTaskSave(event) {
    event.preventDefault();
    hideError(byId("task-error"));
    const id = byId("task-id").value;
    const deadlineValue = byId("task-deadline").value;
    const payload = {
      title: byId("task-title").value.trim(),
      subject: byId("task-subject").value.trim(),
      category: byId("task-category").value,
      priority: byId("task-priority").value,
      estimated_minutes: Number(byId("task-duration").value),
      deadline: deadlineValue || null,
      notes: byId("task-notes").value.trim(),
    };
    byId("task-submit").disabled = true;
    try {
      await api(id ? `/api/tasks/${id}` : "/api/tasks", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      closeModals();
      await refreshAll();
      toast(id ? "Your task has been updated." : "Task added to your study list.");
    } catch (error) {
      showError(byId("task-error"), error.message);
    } finally {
      byId("task-submit").disabled = false;
    }
  }

  async function toggleTask(id) {
    const task = state.tasks.find((item) => item.id === Number(id));
    if (!task) return;
    try {
      await api(`/api/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: task.status === "completed" ? "pending" : "completed" }),
      });
      await refreshAll();
      toast(task.status === "completed" ? "Task moved back to your to-do list." : "Nice work. Task completed!");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function deleteTask() {
    if (!state.deleteId) return;
    try {
      await api(`/api/tasks/${state.deleteId}`, { method: "DELETE" });
      closeModals();
      await refreshAll();
      toast("Task deleted.");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function generateTimetable() {
    const button = byId("generate-timetable");
    const oldLabel = button.innerHTML;
    button.disabled = true;
    button.textContent = "Building your plan...";
    try {
      const result = await api("/api/timetable/generate", {
        method: "POST",
        body: JSON.stringify({
          days: Number(byId("schedule-days").value),
          daily_hours: Number(byId("schedule-hours").value),
          day_start: byId("schedule-start").value,
          day_end: byId("schedule-end").value,
        }),
      });
      await refreshAll();
      setView("timetable");
      if (!result.schedule.length) {
        toast(result.unscheduled ? "No tasks fit this timetable window. Try more days or study hours." : "Add pending tasks to create a timetable.", "error");
      } else {
        toast(`Timetable generated with ${result.schedule.length} session${result.schedule.length === 1 ? "" : "s"}${result.unscheduled ? `; ${result.unscheduled} could not be scheduled` : ""}.`);
      }
    } catch (error) {
      toast(error.message, "error");
    } finally {
      button.disabled = false;
      button.innerHTML = oldLabel;
    }
  }

  async function applyRescue(id) {
    const button = document.querySelector(`.rescue-apply[data-id="${CSS.escape(String(id))}"]`);
    if (button) button.disabled = true;
    try {
      await api(`/api/rescue/${id}/apply`, { method: "POST", body: "{}" });
      await refreshAll();
      toast("A fresh study slot has been added to your timetable.");
    } catch (error) {
      toast(error.message, "error");
      if (button) button.disabled = false;
    }
  }

  function appendChat(role, text, isError = false, isPending = false) {
    const message = document.createElement("div");
    message.className = `chat-message ${role}${isError ? " error" : ""}${isPending ? " pending" : ""}`;
    message.textContent = text;
    byId("chat-messages").append(message);
    byId("chat-messages").scrollTop = byId("chat-messages").scrollHeight;
    return message;
  }

  async function sendChatMessage(rawMessage) {
    const message = rawMessage.trim();
    if (!message) return;
    const input = byId("chat-input");
    const submit = document.querySelector(".send-button");
    appendChat("user", message);
    input.value = "";
    input.style.height = "";
    submit.disabled = true;
    const pending = appendChat("assistant", "Checking with your configured AI provider...", false, true);
    try {
      const result = await api("/api/assistant", {
        method: "POST",
        body: JSON.stringify({ message }),
      });
      pending.remove();
      appendChat("assistant", result.reply);
    } catch (error) {
      pending.remove();
      appendChat("assistant", error.message, true);
    } finally {
      submit.disabled = false;
      input.focus();
    }
  }

  async function logout() {
    try {
      await api("/api/logout", { method: "POST" });
      showLanding();
      toast("You have been logged out.");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  document.addEventListener("click", async (event) => {
    const target = event.target.closest("button, a");
    if (!target) return;
    if (target.matches("[data-auth]")) {
      event.preventDefault();
      if (target.dataset.auth === "demo") {
        try {
          const result = await api("/api/login", {
            method: "POST",
            body: JSON.stringify({ email: "demo@studysync.app", password: "StudySync123!" }),
          });
          showApp(result.user);
          toast("You're exploring StudySync with the demo account.");
        } catch (error) {
          toast(error.message, "error");
        }
      } else {
        openAuth(target.dataset.auth);
      }
      return;
    }
    if (target.matches("[data-close-modal]")) {
      closeModals();
      return;
    }
    if (target.dataset.view || target.dataset.viewLink) {
      event.preventDefault();
      setView(target.dataset.view || target.dataset.viewLink);
      return;
    }
    if (target.matches("[data-open-task]")) {
      openTask();
      return;
    }
    if (target.id === "auth-switch") {
      openAuth(state.authMode === "login" ? "register" : "login");
      return;
    }
    if (target.id === "logout-button") {
      await logout();
      return;
    }
    if (target.id === "generate-timetable") {
      await generateTimetable();
      return;
    }
    if (target.id === "confirm-delete") {
      await deleteTask();
      return;
    }
    if (target.id === "notification-button") {
      setView("tasks");
      if (state.reminders.length) toast(`${state.reminders.length} deadline reminder${state.reminders.length === 1 ? "" : "s"} need your attention.`);
      return;
    }
    if (target.id === "dismiss-reminders") {
      state.reminders.forEach((reminder) => sessionStorage.setItem(`dismiss-reminder-${reminder.id}-${reminder.deadline}`, "1"));
      renderReminders();
      return;
    }
    if (target.matches(".filter-tab")) {
      state.filter = target.dataset.filter;
      document.querySelectorAll(".filter-tab").forEach((tab) => tab.classList.toggle("active", tab === target));
      renderTasks();
      return;
    }
    if (target.matches("[data-action='toggle-task']")) {
      await toggleTask(target.dataset.id);
      return;
    }
    if (target.matches("[data-action='edit-task']")) {
      const task = state.tasks.find((item) => item.id === Number(target.dataset.id));
      if (task) openTask(task);
      return;
    }
    if (target.matches("[data-action='delete-task']")) {
      state.deleteId = target.dataset.id;
      openModal("confirm-modal");
      return;
    }
    if (target.matches("[data-action='apply-rescue']")) {
      await applyRescue(target.dataset.id);
      return;
    }
    if (target.matches("[data-prompt]")) {
      setView("assistant");
      await sendChatMessage(target.dataset.prompt);
    }
  });

  document.addEventListener("click", (event) => {
    if (event.target.classList.contains("modal-backdrop")) closeModals();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModals();
  });
  byId("auth-form").addEventListener("submit", handleAuth);
  byId("task-form").addEventListener("submit", handleTaskSave);
  byId("task-search").addEventListener("input", (event) => {
    state.search = event.target.value.trim();
    renderTasks();
  });
  byId("chat-form").addEventListener("submit", (event) => {
    event.preventDefault();
    sendChatMessage(byId("chat-input").value);
  });
  byId("chat-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      byId("chat-form").requestSubmit();
    }
  });
  byId("chat-input").addEventListener("input", (event) => {
    event.target.style.height = "auto";
    event.target.style.height = `${Math.min(event.target.scrollHeight, 110)}px`;
  });

  api("/api/me")
    .then((result) => result.user ? showApp(result.user) : showLanding())
    .catch((error) => {
      showLanding();
      toast(`Could not connect to StudySync: ${error.message}`, "error");
    });
})();
