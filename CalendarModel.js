function pad(value) {
  return value < 10 ? "0" + value : String(value)
}

function dateKey(date) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return ""
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate())
}

function parseDate(value) {
  if (value instanceof Date) return new Date(value.getTime())
  var raw = String(value || "")
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    var fields = raw.split("-")
    var year = Number(fields[0])
    var month = Number(fields[1]) - 1
    var day = Number(fields[2])
    var date = new Date(year, month, day, 12, 0, 0, 0)
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day)
      return null
    return date
  }
  var parsed = new Date(raw)
  return isNaN(parsed.getTime()) ? null : parsed
}

function addDays(date, amount) {
  var result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0)
  result.setDate(result.getDate() + amount)
  return result
}

function stepMonth(year, month, delta) {
  var date = new Date(year, month + delta, 1, 12, 0, 0, 0)
  return { year: date.getFullYear(), month: date.getMonth() }
}

function normalizedWeekStart(value, fallback) {
  var numeric = Number(value)
  if (value !== null && value !== undefined && value !== ""
      && numeric >= 0 && numeric <= 6) return Math.floor(numeric)
  // Qt uses Sunday=0 in JavaScript dates, while Locale firstDayOfWeek uses
  // Sunday=7. Normalize either representation to the JavaScript convention.
  numeric = Number(fallback)
  if (numeric === 7) return 0
  if (numeric >= 1 && numeric <= 6) return Math.floor(numeric)
  return 1
}

function writableCalendars(calendars) {
  var input = Array.isArray(calendars) ? calendars : []
  return input.filter(function(calendar) {
    return calendar && calendar.writable !== false && calendar.readOnly !== true
  })
}

function eventsForCalendar(events, calendarId) {
  var input = Array.isArray(events) ? events : []
  var selected = String(calendarId || "")
  if (!selected) return input.slice()
  return input.filter(function(event) {
    return event && String(event.calendarId || "") === selected
  })
}

function agendaTimelineEvents(events) {
  var result = (Array.isArray(events) ? events : []).filter(function(event) {
    return eventStart(event) !== null
  }).slice()
  result.sort(function(left, right) {
    var leftStart = eventStart(left)
    var rightStart = eventStart(right)
    var leftDay = dateKey(leftStart)
    var rightDay = dateKey(rightStart)
    if (leftDay !== rightDay) return leftDay < rightDay ? -1 : 1
    if (!!left.allDay !== !!right.allDay) return left.allDay ? -1 : 1
    var timeDifference = leftStart.getTime() - rightStart.getTime()
    if (timeDifference !== 0) return timeDifference
    return eventTitle(left).localeCompare(eventTitle(right))
  })
  return result
}

function agendaAnchorIndex(events, selectedDate) {
  var date = selectedDate instanceof Date && !isNaN(selectedDate.getTime())
    ? selectedDate : new Date()
  var key = dateKey(date)
  var input = Array.isArray(events) ? events : []
  for (var index = 0; index < input.length; index++) {
    var start = eventStart(input[index])
    if (start && dateKey(start) >= key) return index
  }
  return input.length ? input.length - 1 : -1
}

function agendaTimeLabel(event, locale, referenceDate) {
  var start = eventStart(event)
  if (!start) return ""
  var reference = referenceDate instanceof Date ? referenceDate : new Date()
  var day = dateKey(start) === dateKey(reference)
    ? "Today" : Qt.formatDate(start, "ddd, MMM d")
  return day + " · " + timeLabel(event, locale)
}

function upcomingEvents(events, selectedDate, limit) {
  var date = selectedDate instanceof Date && !isNaN(selectedDate.getTime())
    ? selectedDate : new Date()
  var cutoff = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
  var cutoffTime = cutoff.getTime()
  var cutoffKey = dateKey(cutoff)
  var result = agendaTimelineEvents(events).filter(function(event) {
    if (event && event.allDay) {
      if (event.endDate) return String(event.endDate).slice(0, 10) > cutoffKey
      return String(event.startDate || "").slice(0, 10) >= cutoffKey
    }
    var start = eventStart(event)
    var end = eventEnd(event)
    if (end) return end.getTime() > cutoffTime
    return start && start.getTime() >= cutoffTime
  })
  var maximum = Math.max(0, Number(limit || result.length))
  return result.slice(0, maximum)
}

function monthGrid(year, month, weekStart, today, selected, marks) {
  var first = new Date(year, month, 1, 12, 0, 0, 0)
  var offset = (first.getDay() - weekStart + 7) % 7
  var cursor = addDays(first, -offset)
  var todayKey = dateKey(today)
  var selectedKey = dateKey(selected)
  var result = []
  for (var index = 0; index < 42; index++) {
    var key = dateKey(cursor)
    result.push({
      date: new Date(cursor.getTime()),
      key: key,
      day: cursor.getDate(),
      inMonth: cursor.getMonth() === month,
      today: key === todayKey,
      selected: key === selectedKey,
      eventCount: marks && marks[key] ? Number(marks[key]) : 0
    })
    cursor = addDays(cursor, 1)
  }
  return result
}

function eventStart(event) {
  if (!event) return null
  if (event.allDay) return parseDate(event.startDate)
  return parseDate(event.start || event.startUtc || event.startDateTime)
}

function eventEnd(event) {
  if (!event) return null
  if (event.allDay) return parseDate(event.endDate)
  return parseDate(event.end || event.endUtc || event.endDateTime)
}

function eventDateKey(event) {
  if (!event) return ""
  if (event.allDay && event.startDate) return String(event.startDate).slice(0, 10)
  return dateKey(eventStart(event))
}

function occursOn(event, key) {
  if (!event || !key) return false
  var day = parseDate(key)
  var start = eventStart(event)
  var end = eventEnd(event)
  if (!day || !start) return false
  if (event.allDay) {
    var selectedKey = dateKey(day)
    var startKey = dateKey(start)
    var endKey = dateKey(end)
    // A missing, equal, or otherwise non-exclusive endKey means a one-day
    // event. Mirrors the normalization eventMarks() already applies below.
    if (endKey !== "" && endKey <= startKey) endKey = ""
    return startKey !== "" && selectedKey >= startKey
      && (endKey === "" ? selectedKey === startKey : selectedKey < endKey)
  }
  var dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, 0)
  var dayEnd = new Date(dayStart.getTime())
  dayEnd.setDate(dayEnd.getDate() + 1)
  if (!end || end.getTime() <= start.getTime()) end = new Date(start.getTime() + 1)
  return start.getTime() < dayEnd.getTime() && end.getTime() > dayStart.getTime()
}

function eventsForDate(events, key) {
  var result = []
  var input = Array.isArray(events) ? events : []
  for (var index = 0; index < input.length; index++) {
    if (occursOn(input[index], key)) result.push(input[index])
  }
  result.sort(function(left, right) {
    if (!!left.allDay !== !!right.allDay) return left.allDay ? -1 : 1
    var leftStart = eventStart(left)
    var rightStart = eventStart(right)
    return (leftStart ? leftStart.getTime() : 0) - (rightStart ? rightStart.getTime() : 0)
  })
  return result
}

function eventMarks(events) {
  var result = {}
  var input = Array.isArray(events) ? events : []
  for (var index = 0; index < input.length; index++) {
    var event = input[index]
    var start = eventStart(event)
    if (!start) continue
    var end = eventEnd(event)
    if (!end || end <= start) end = addDays(start, 1)
    var cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12, 0, 0, 0)
    var last = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 12, 0, 0, 0)
    // End dates for all-day events are exclusive. Timed events ending after
    // midnight still mark their final day.
    if (event.allDay || (end.getHours() === 0 && end.getMinutes() === 0 && end.getSeconds() === 0))
      last = addDays(last, -1)
    var guard = 0
    while (cursor <= last && guard++ < 370) {
      var key = dateKey(cursor)
      result[key] = (result[key] || 0) + 1
      cursor = addDays(cursor, 1)
    }
  }
  return result
}

function timelineLayout(events, startDate, dayCount) {
  var result = []
  var source = Array.isArray(events) ? events : []
  var count = Math.max(1, Number(dayCount || 1))
  for (var dayIndex = 0; dayIndex < count; dayIndex++) {
    var day = addDays(startDate, dayIndex)
    var key = dateKey(day)
    var timed = []
    for (var index = 0; index < source.length; index++) {
      var event = source[index]
      if (!event || event.allDay || !occursOn(event, key)) continue
      var start = eventStart(event)
      var end = eventEnd(event)
      if (!start) continue
      var dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, 0)
      var dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 0, 0, 0, 0)
      var clippedStart = start < dayStart ? 0 : wallClockMinutes(start)
      var clippedEnd = !end ? Math.min(1440, clippedStart + 30)
        : end >= dayEnd ? 1440 : wallClockMinutes(end)
      if (clippedEnd <= clippedStart) clippedEnd = Math.min(1440, clippedStart + 20)
      timed.push({
        event: event,
        startMinute: clippedStart,
        endMinute: clippedEnd
      })
    }
    timed.sort(function(left, right) {
      return left.startMinute - right.startMinute || right.endMinute - left.endMinute
    })

    var activeEnds = []
    var cluster = []
    function finishCluster() {
      var columns = Math.max(1, activeEnds.length)
      for (var clusterIndex = 0; clusterIndex < cluster.length; clusterIndex++) {
        cluster[clusterIndex].columns = columns
        result.push(cluster[clusterIndex])
      }
      activeEnds = []
      cluster = []
    }

    for (var timedIndex = 0; timedIndex < timed.length; timedIndex++) {
      var item = timed[timedIndex]
      var anyActive = false
      for (var activeIndex = 0; activeIndex < activeEnds.length; activeIndex++) {
        if (activeEnds[activeIndex] > item.startMinute) anyActive = true
      }
      if (!anyActive && cluster.length > 0) finishCluster()
      var column = 0
      while (column < activeEnds.length && activeEnds[column] > item.startMinute) column++
      if (column === activeEnds.length) activeEnds.push(item.endMinute)
      else activeEnds[column] = item.endMinute
      cluster.push({
        event: item.event,
        dayIndex: dayIndex,
        column: column,
        columns: 1,
        startMinute: item.startMinute,
        endMinute: item.endMinute
      })
    }
    if (cluster.length > 0) finishCluster()
  }
  return result
}

// The grid is labeled in local wall-clock hours. Elapsed milliseconds since
// midnight differ on DST transition days, so position by displayed clock time.
// Repeated fall-back times intentionally overlap in the compact view.
function wallClockMinutes(date) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return 0
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

function timeLabel(event, locale) {
  if (!event) return ""
  if (event.allDay) return "ALL DAY"
  var start = eventStart(event)
  if (!start) return ""
  return start.toLocaleTimeString(locale || Qt.locale(), Locale.ShortFormat)
}

function durationLabel(milliseconds) {
  if (!isFinite(milliseconds)) return ""
  var minutes = Math.round(milliseconds / 60000)
  if (minutes <= 0) return "now"
  if (minutes < 60) return "in " + minutes + "m"
  var hours = Math.floor(minutes / 60)
  var remainder = minutes % 60
  if (hours < 24) return "in " + hours + "h" + (remainder ? " " + remainder + "m" : "")
  var days = Math.floor(hours / 24)
  return "in " + days + "d"
}

function upNextLabel(event, now) {
  if (!event) return "No upcoming events"
  if (event.allDay) return "All day"
  var start = eventStart(event)
  var end = eventEnd(event)
  var current = now instanceof Date ? now : new Date()
  if (start && end && current >= start && current < end) return "Now"
  return start ? durationLabel(start.getTime() - current.getTime()) : ""
}

function currentEvent(events, now) {
  var current = now instanceof Date ? now : new Date()
  var matches = (Array.isArray(events) ? events : []).filter(function(event) {
    if (event && event.allDay) return false
    var start = eventStart(event)
    var end = eventEnd(event)
    return start && end && start <= current && current < end
  })
  matches.sort(function(left, right) {
    return eventEnd(left).getTime() - eventEnd(right).getTime()
  })
  return matches.length ? matches[0] : null
}

function syncSummary(status) {
  var result = {
    authRequired: false,
    error: false,
    syncing: false,
    stale: false,
    retrying: false,
    message: ""
  }

  function visit(value, depth) {
    if (!value || depth > 8) return
    if (Array.isArray(value)) {
      for (var arrayIndex = 0; arrayIndex < value.length; arrayIndex++)
        visit(value[arrayIndex], depth + 1)
      return
    }
    if (typeof value !== "object") return

    var state = String(value.state || "").toLowerCase()
    if (state === "reauthorization_required" || state === "authentication_required"
        || state === "auth_required") result.authRequired = true
    else if (state === "error" || state === "unavailable") result.error = true
    else if (state === "retry_wait") result.retrying = true
    else if (state === "syncing" || state === "refreshing" || state === "sending"
        || state === "authorizing") result.syncing = true
    else if (state === "stale") result.stale = true

    if (value.stale === true) result.stale = true
    if (!result.message) result.message = String(value.errorMessage || value.message || "")
    for (var key in value) {
      if (key !== "errorMessage" && key !== "message" && key !== "state")
        visit(value[key], depth + 1)
    }
  }

  visit(status, 0)
  return result
}

function validatedHttpsUrl(value) {
  var url = String(value || "")
  if (!url || url !== url.trim() || /[\u0000-\u0020\u007f\\]/.test(url)) return ""
  var match = url.match(/^https:\/\/([^\/?#]+)(?:[\/?#].*)?$/i)
  if (!match || match[1].indexOf("@") !== -1) return ""
  var authority = match[1]
  var port = ""
  if (authority.charAt(0) === "[") {
    var ipv6 = authority.match(/^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/i)
    if (!ipv6) return ""
    port = ipv6[2] || ""
  } else {
    var portMatch = authority.match(/^(.*?)(?::(\d{1,5}))?$/)
    var host = portMatch ? portMatch[1] : ""
    port = portMatch ? portMatch[2] || "" : ""
    if (!/^[a-z0-9.-]+$/i.test(host) || host.charAt(0) === "."
        || host.charAt(host.length - 1) === "." || host.indexOf("..") !== -1)
      return ""
    var labels = host.split(".")
    for (var index = 0; index < labels.length; index++) {
      if (!labels[index] || labels[index].charAt(0) === "-"
          || labels[index].charAt(labels[index].length - 1) === "-") return ""
    }
  }
  if (port && Number(port) > 65535) return ""
  return url
}

function meetingUrl(event) {
  if (!event) return ""
  var direct = validatedHttpsUrl(event.meetingUrl)
  if (direct) return direct
  var haystack = [event.url, event.location, event.description].join(" ")
  var match = haystack.match(/https:\/\/[^\s<>\"]+/i)
  return match ? validatedHttpsUrl(match[0].replace(/[),.;]+$/, "")) : ""
}

function filteredEvents(events, query) {
  var normalized = String(query || "").trim().toLowerCase()
  if (!normalized) return Array.isArray(events) ? events.slice(0) : []
  var input = Array.isArray(events) ? events : []
  return input.filter(function(event) {
    if (!event || typeof event !== "object") return false
    var attendees = Array.isArray(event.attendees) ? event.attendees.map(function(item) {
      return item && typeof item === "object" ? String(item.name || item.email || "") : ""
    }).join(" ") : ""
    var text = [event.title, event.summary, event.location, event.notes, event.description, attendees].join(" ").toLowerCase()
    return text.indexOf(normalized) !== -1
  })
}

function eventTitle(event) {
  return String(event && (event.title || event.summary) || "Untitled event")
}

// `widget.snapshot` represents an absent current/up-next event as an empty
// object so its JSON shape remains stable. QML treats that object as truthy,
// therefore presentation code must use this predicate rather than a raw
// truthiness check before showing an event affordance.
function hasEvent(event) {
  return !!event && typeof event === "object" && String(event.id || "").trim() !== ""
}

function eventOccurrenceId(event) {
  return String(event && (event.recurrenceId || event.occurrenceId || event.occurrenceStart) || "")
}

function findEventByIdentity(events, target) {
  if (!hasEvent(target)) return null
  var targetId = String(target.id)
  var occurrenceId = eventOccurrenceId(target)
  var input = Array.isArray(events) ? events : []
  for (var index = 0; index < input.length; index++) {
    var event = input[index]
    if (!hasEvent(event) || String(event.id) !== targetId) continue
    if (eventOccurrenceId(event) === occurrenceId) return event
  }
  return null
}

function calendarColor(event, calendars, fallback) {
  if (event && event.color) return String(event.color)
  var input = Array.isArray(calendars) ? calendars : []
  for (var index = 0; index < input.length; index++) {
    if (input[index] && typeof input[index] === "object"
        && String(input[index].id) === String(event && event.calendarId || ""))
      return String(input[index].color || fallback)
  }
  return fallback
}

function clientMutationId() {
  return "widget-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 0x100000000).toString(36)
}

// Tasks (IPC 2.2). Due days are yyyy-MM-dd text, which sorts the same way as
// the days themselves, so tasks are grouped and ordered without parsing.

function taskListsById(lists) {
  var result = {}
  var input = Array.isArray(lists) ? lists : []
  for (var index = 0; index < input.length; index++) {
    if (input[index] && typeof input[index] === "object")
      result[String(input[index].id)] = input[index]
  }
  return result
}

// Tasks from disabled lists stay out of the widget, as in the app's
// "All lists" view. A task whose list is unknown is left out too.
function visibleTasks(tasks, lists) {
  var byId = taskListsById(lists)
  var input = Array.isArray(tasks) ? tasks : []
  return input.filter(function(task) {
    var list = task && byId[String(task.listId)]
    return !!list && list.enabled !== false
  })
}

function taskGroupKey(task, todayKey) {
  if (task && task.completed) return "completed"
  var due = String(task && task.dueDate || "")
  if (!due) return "undated"
  if (due < todayKey) return "overdue"
  return due === todayKey ? "today" : "upcoming"
}

function compareTasks(left, right) {
  var leftDue = String(left.dueDate || "")
  var rightDue = String(right.dueDate || "")
  if (leftDue !== rightDue) {
    if (!leftDue) return 1
    if (!rightDue) return -1
    return leftDue < rightDue ? -1 : 1
  }
  if (leftDue) {
    var leftTime = taskDueUtcTime(left)
    var rightTime = taskDueUtcTime(right)
    if (leftTime !== rightTime) {
      if (leftTime === null) return 1
      if (rightTime === null) return -1
      return leftTime - rightTime
    }
  }
  return String(left.title || "").localeCompare(String(right.title || ""))
}

function taskDueUtcTime(task) {
  var raw = String(task && task.dueUtc || "").trim()
  if (!raw || /^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  var parsed = parseDate(raw)
  return parsed ? parsed.getTime() : null
}

// Orders tasks inside one group so subtasks appear directly under their
// parent when both live in the same group. Cycle-safe.
function nestTaskMembers(members) {
  var byId = {}
  var childrenByParent = {}
  for (var index = 0; index < members.length; index++)
    byId[String(members[index].id)] = members[index]
  var roots = []
  for (var memberIndex = 0; memberIndex < members.length; memberIndex++) {
    var task = members[memberIndex]
    var parentId = String(task.parentId || "")
    if (parentId && parentId !== String(task.id) && byId[parentId]) {
      if (!childrenByParent[parentId]) childrenByParent[parentId] = []
      childrenByParent[parentId].push(task)
    } else {
      roots.push(task)
    }
  }
  var ordered = []
  var visited = {}
  function visit(item, depth) {
    var id = String(item.id)
    if (visited[id]) return
    visited[id] = true
    ordered.push({ task: item, depth: Math.min(depth, 3) })
    var children = childrenByParent[id] || []
    for (var childIndex = 0; childIndex < children.length; childIndex++)
      visit(children[childIndex], depth + 1)
  }
  for (var rootIndex = 0; rootIndex < roots.length; rootIndex++)
    visit(roots[rootIndex], 0)
  for (var cycleIndex = 0; cycleIndex < members.length; cycleIndex++) {
    var cycleItem = members[cycleIndex]
    var cycleId = String(cycleItem.id)
    if (!visited[cycleId]) {
      visited[cycleId] = true
      ordered.push({ task: cycleItem, depth: 0 })
    }
  }
  return ordered
}

function taskGroupLabel(key) {
  if (key === "overdue") return "OVERDUE"
  if (key === "today") return "TODAY"
  if (key === "upcoming") return "UPCOMING"
  return "NO DATE"
}

// Rows for the Tasks view: {kind: "header", key, label, count} followed by
// {kind: "task", task, group, color, readOnly, depth}. Open tasks only;
// completed tasks leave the view once the daemon confirms the change.
function taskRows(tasks, lists, todayKey) {
  var byId = taskListsById(lists)
  var order = ["overdue", "today", "upcoming", "undated"]
  var groups = {}
  var input = visibleTasks(tasks, lists)
  for (var index = 0; index < input.length; index++) {
    var key = taskGroupKey(input[index], todayKey)
    if (key === "completed") continue
    if (!groups[key]) groups[key] = []
    groups[key].push(input[index])
  }
  var rows = []
  for (var groupIndex = 0; groupIndex < order.length; groupIndex++) {
    var groupKey = order[groupIndex]
    var members = groups[groupKey]
    if (!members || members.length === 0) continue
    members.sort(compareTasks)
    var nested = nestTaskMembers(members)
    rows.push({ kind: "header", key: groupKey, label: taskGroupLabel(groupKey), count: members.length })
    for (var memberIndex = 0; memberIndex < nested.length; memberIndex++) {
      var item = nested[memberIndex]
      var list = byId[String(item.task.listId)]
      rows.push({
        kind: "task",
        task: item.task,
        group: groupKey,
        color: String(list.color || ""),
        readOnly: list.readOnly === true,
        depth: item.depth
      })
    }
  }
  return rows
}

// Open tasks due today or earlier in the visible lists.
function dueTaskCount(tasks, lists, todayKey) {
  var count = 0
  var input = visibleTasks(tasks, lists)
  for (var index = 0; index < input.length; index++) {
    var due = String(input[index].dueDate || "")
    if (!input[index].completed && due && due <= todayKey) count++
  }
  return count
}

function taskDueTimeLabel(task, locale) {
  var raw = String(task && task.dueUtc || "").trim()
  if (!raw || /^\d{4}-\d{2}-\d{2}$/.test(raw)) return ""
  var parsed = parseDate(raw)
  if (!parsed) return ""
  if (locale) return parsed.toLocaleTimeString(locale, Locale.ShortFormat)
  return pad(parsed.getHours()) + ":" + pad(parsed.getMinutes())
}

function taskDueLabel(task, today, locale) {
  var due = parseDate(String(task && task.dueDate || ""))
  if (!due) return ""
  var todayKey = dateKey(today)
  var key = dateKey(due)
  var label
  if (key === todayKey) label = "Today"
  else if (key === dateKey(addDays(today, 1))) label = "Tomorrow"
  else if (key === dateKey(addDays(today, -1))) label = "Yesterday"
  else {
    var format = due.getFullYear() === today.getFullYear() ? "ddd, MMM d" : "MMM d, yyyy"
    label = locale ? due.toLocaleDateString(locale, format) : key
  }
  var timeText = taskDueTimeLabel(task, locale)
  return timeText ? label + " · " + timeText : label
}

function taskPriorityTier(priority) {
  var numeric = Number(priority)
  if (!isFinite(numeric) || numeric <= 0 || numeric > 9) return ""
  var level = Math.floor(numeric)
  if (level >= 1 && level <= 4) return "high"
  if (level === 5) return "medium"
  if (level >= 6 && level <= 9) return "low"
  return ""
}

function taskPriorityLabel(priority) {
  var tier = taskPriorityTier(priority)
  if (tier === "high") return "High"
  if (tier === "medium") return "Med"
  if (tier === "low") return "Low"
  return ""
}

function taskRecurrenceLabel(rule) {
  var normalized = String(rule || "").trim().replace(/^RRULE:/i, "").trim().toUpperCase()
  if (!normalized) return ""
  var intervalMatch = normalized.match(/(?:^|;)INTERVAL=(\d+)(?:;|$)/)
  if (intervalMatch && Number(intervalMatch[1]) > 1) return "Repeats"
  var freqMatch = normalized.match(/(?:^|;)FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(?:;|$)/)
  if (!freqMatch) return "Repeats"
  if (freqMatch[1] === "DAILY") return "Daily"
  if (freqMatch[1] === "WEEKLY") return "Weekly"
  if (freqMatch[1] === "MONTHLY") return "Monthly"
  if (freqMatch[1] === "YEARLY") return "Yearly"
  return "Repeats"
}

function taskSubtitle(task, today, locale) {
  var parts = [
    taskDueLabel(task, today, locale),
    taskRecurrenceLabel(task && task.recurrenceRule),
    task && task.dirty ? "Syncing" : ""
  ]
  return parts.filter(function(value) { return value !== "" }).join(" · ")
}

// New tasks go to the device-only list, as in the app, unless it is hidden or
// missing; then to the first writable enabled list.
function defaultTaskListId(lists) {
  var input = Array.isArray(lists) ? lists : []
  var fallback = ""
  for (var index = 0; index < input.length; index++) {
    var list = input[index]
    if (!list || list.readOnly === true || list.enabled === false) continue
    if (String(list.id) === "local-tasks") return "local-tasks"
    if (!fallback) fallback = String(list.id)
  }
  return fallback
}

// App preferences use Qt weekdays (1..7), with zero selecting the locale.
function appWeekStart(value, fallback) {
  var day = Number(value)
  return day >= 1 && day <= 7 ? day % 7 : normalizedWeekStart(null, fallback)
}

function reminderMinutes(value, fallback) {
  if (value === "none") return -1
  if (value === null || value === undefined || value === "") return fallback
  var minutes = Number(value)
  return isFinite(minutes) && minutes >= 0 ? Math.round(minutes) : fallback
}

function defaultReminders(preferences, calendarId, allDay) {
  var values = preferences || {}
  var value = allDay ? values.defaultAllDayReminderMinutes : values.defaultReminderMinutes
  var minutes = reminderMinutes(value, 15)
  var overrides = values.calendarDefaultReminders
  if (overrides && typeof overrides === "object" && !Array.isArray(overrides)
      && Object.prototype.hasOwnProperty.call(overrides, calendarId))
    minutes = reminderMinutes(overrides[calendarId], minutes)
  if (minutes < 0) return []
  return [{method: "popup", minutes: Math.round(minutes)}]
}

// Keep the date unambiguous while accepting the desktop's compact time forms.
function parseLocalEntry(value) {
  var match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?$/i)
  if (!match) return null
  var year = Number(match[1]), month = Number(match[2]) - 1, day = Number(match[3])
  var hour = Number(match[4] || 0), minute = Number(match[5] || 0)
  if (match[6]) {
    if (hour < 1 || hour > 12) return null
    hour = hour % 12 + (match[6].toLowerCase() === "pm" ? 12 : 0)
  }
  var date = new Date(year, month, day, hour, minute, 0, 0)
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day
      || date.getHours() !== hour || date.getMinutes() !== minute) return null
  return date
}
