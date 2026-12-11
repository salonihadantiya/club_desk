
const byId = id => document.getElementById(id)

const editor = byId('editor')
const fields = byId('editor-fields')
const actions = byId('editor-actions')

const labels = {
  open: 'Open',
  blocked: 'Blocked',
  submitted: 'Awaiting review',
  approved: 'Approved'
}

const priorities = {
  high: 'High',
  medium: 'Medium',
  low: 'Low'
}

const dayFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})

const displayDay = day => dayFormat.format(new Date(day))

function todayString() {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isEssential(task) {
  return task.essential === true || Number(task.essential) === 1
}

function isOverdue(task) {
  return task.status !== 'approved' && task.due < todayString()
}

// Add Smart Insights without changing index.html or style.css.
function setupInsights() {
  if (byId('smart-insights')) return

  const style = document.createElement('style')
  style.textContent = `
    #smart-insights {
      margin: 0 0 1.5rem;
    }
    #smart-insights .insight-heading {
      margin-bottom: .8rem;
      font-size: 1.15rem;
    }
    #smart-insights .insight-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: .8rem;
      margin-bottom: 1rem;
    }
    #smart-insights .insight-card {
      background: white;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 1rem;
      box-shadow: 0 5px 20px #202d4b08;
    }
    #smart-insights .insight-card span {
      display: block;
      color: var(--muted);
      font-size: .83rem;
      font-weight: 600;
    }
    #smart-insights .insight-card strong {
      display: block;
      margin-top: .25rem;
      font-size: 1.8rem;
    }
    #smart-insights .attention-panel {
      background: white;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 1rem 1.2rem;
    }
    #smart-insights .attention-panel h3 {
      margin-bottom: .7rem;
      font-size: 1rem;
    }
    #smart-insights .attention-list {
      display: grid;
      gap: .6rem;
      padding: 0;
      margin: 0;
      list-style: none;
    }
    #smart-insights .attention-list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: .8rem;
      padding: .65rem 0;
      border-top: 1px solid var(--line);
    }
    #smart-insights .attention-list li:first-child {
      border-top: 0;
    }
    #smart-insights .attention-reason {
      color: #a13b35;
      font-size: .78rem;
      font-weight: 700;
      white-space: nowrap;
    }
    #smart-insights .attention-empty {
      color: var(--muted);
      padding: .5rem 0;
    }
    tr.overdue-row td {
      background: #fff8f7;
    }
    tr.overdue-row td:first-child strong::after {
      content: " · Overdue";
      color: #b4233c;
      font-size: .75rem;
      font-weight: 700;
    }
    @media (max-width: 650px) {
      #smart-insights .insight-grid {
        grid-template-columns: 1fr;
      }
    }
  `
  document.head.append(style)

  const section = node('section')
  section.id = 'smart-insights'
  section.innerHTML = `
    <h2 class="insight-heading">Smart Event Insights</h2>
    <div class="insight-grid">
      <article class="insight-card">
        <span>Essential Pending</span>
        <strong id="insight-essential">0</strong>
      </article>
      <article class="insight-card">
        <span>Overdue Tasks</span>
        <strong id="insight-overdue">0</strong>
      </article>
      <article class="insight-card">
        <span>Blocked Tasks</span>
        <strong id="insight-blocked">0</strong>
      </article>
    </div>
    <div class="attention-panel">
      <h3>Needs Attention</h3>
      <ul id="attention-list" class="attention-list"></ul>
    </div>
  `

  byId('event-board').insertBefore(
    section,
    byId('views')
  )

  const filter = byId('task-filter')
  if (![...filter.options].some(option => option.value === 'overdue')) {
    const option = node('option', 'Overdue')
    option.value = 'overdue'
    filter.append(option)
  }
}

let actor
let eventId
let snapshot
let view = 'board'
let save

function node(tag, text, className) {
  const item = document.createElement(tag)
  if (text !== undefined) item.textContent = text
  if (className) item.className = className
  return item
}

function button(text, handler, className) {
  const item = node('button', text, className)
  item.type = 'button'
  item.addEventListener('click', handler)
  return item
}

async function api(path, data) {
  const response = await fetch('/api/' + path, data === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })

  const payload = await response.json()

  if (!response.ok) {
    const error = new Error(payload.error || 'Something went wrong.')
    error.status = response.status

    if (error.status === 401 && path !== 'login' && path !== 'session') {
      showLogin()
    }

    throw error
  }

  return payload
}

const canManage = () =>
  ['Secretary', 'Event lead'].includes(actor?.role)

function showLogin() {
  actor = undefined
  eventId = undefined
  snapshot = undefined

  if (editor.open) editor.close()

  byId('workspace').hidden = true
  byId('login').hidden = false
  byId('login-form').reset()
  byId('login-error').textContent = ''
}

async function openWorkspace(person) {
  actor = person

  byId('login').hidden = true
  byId('workspace').hidden = false
  byId('event-board').hidden = true
  byId('notice').textContent = ''

  byId('account-name').textContent = actor.name
  byId('account-role').textContent = actor.role
  byId('avatar').textContent = actor.name[0]

  byId('new-event').hidden = !canManage()
  byId('new-task').hidden = !canManage()

  const events = await api('events')

  if (!events.length) {
    byId('event-board').hidden = true
    byId('notice').textContent = 'No events available.'
    return
  }

  await selectEvent(events[0].id, events)
}

function renderNavigation(events) {
  byId('event-list').replaceChildren(
    ...events.map(event => {
      const item = button(
        event.title,
        () => selectEvent(event.id, events).catch(report)
      )

      if (event.id === eventId) {
        item.setAttribute('aria-current', 'true')
      }

      item.append(node('small', displayDay(event.day)))
      return item
    })
  )
}

async function selectEvent(id, events, data) {
  eventId = id
  renderNavigation(events)

  byId('notice').textContent = ''
  byId('task-search').value = ''
  byId('task-filter').value = ''
  byId('event-board').hidden = true

  showView('board')

  const next = data || await api('events/' + id)

  if (eventId !== id) return

  render(next)
  byId('event-board').hidden = false
}

function showView(next) {
  view = next

  for (const tab of byId('views').querySelectorAll('button')) {
    const active = tab.dataset.view === view
    tab.setAttribute('aria-pressed', String(active))
    byId(tab.dataset.view).hidden = !active
  }
}

function renderInsights(tasks) {
  const essentialPending = tasks.filter(
    task => isEssential(task) && task.status !== 'approved'
  )

  const overdue = tasks.filter(isOverdue)
  const blocked = tasks.filter(task => task.status === 'blocked')

  byId('insight-essential').textContent = essentialPending.length
  byId('insight-overdue').textContent = overdue.length
  byId('insight-blocked').textContent = blocked.length

  const attention = new Map()

  for (const task of essentialPending) {
    attention.set(task.id, {
      task,
      reason: 'Essential pending'
    })
  }

  for (const task of overdue) {
    attention.set(task.id, {
      task,
      reason: 'Overdue'
    })
  }

  for (const task of blocked) {
    attention.set(task.id, {
      task,
      reason: 'Blocked'
    })
  }

  const list = byId('attention-list')
  const items = [...attention.values()].slice(0, 6)

  list.replaceChildren()

  if (!items.length) {
    list.append(node('li', 'Everything looks on track!', 'attention-empty'))
    return
  }

  for (const entry of items) {
    const item = node('li')
    const title = node('strong', entry.task.title)
    const reason = node('span', entry.reason, 'attention-reason')

    item.append(title, reason)
    list.append(item)
  }
}

function render(data) {
  snapshot = data

  const { event, tasks, people, activity, progress, status } = data

  byId('event-title').textContent = event.title
  byId('event-date').textContent = displayDay(event.day)
  byId('goal').textContent = event.goal

  byId('event-status').textContent = status
  byId('event-status').className =
    'pill ' + (status === 'Ready' ? 'approved' : 'open')

  byId('progress').textContent = progress + '%'
  byId('progress-bar').value = progress
  byId('progress-bar').setAttribute('aria-label', 'Event readiness')

  const counts = Object.fromEntries(
    Object.keys(labels).map(status => [
      status,
      tasks.filter(task => task.status === status).length
    ])
  )

  byId('approved').textContent = counts.approved + ' / ' + tasks.length
  byId('review').textContent = counts.submitted
  byId('blocked').textContent = counts.blocked

  renderInsights(tasks)

  byId('people').replaceChildren(
    ...people.map(person => {
      const item = node('li')
      item.append(
        node('strong', person.name + ' · ' + person.role),
        node('p', person.responsibility)
      )
      return item
    })
  )

  byId('activity').replaceChildren(
    ...activity.map(entry => {
      const item = node('li')

      item.append(node(
        'strong',
        entry.name + ' · ' + entry.action + ' · ' + entry.title
      ))

      if (entry.note) item.append(node('p', entry.note))

      const time = node('time', displayDay(entry.created_at))
      time.dateTime = entry.created_at
      item.append(time)

      return item
    })
  )

  if (!activity.length) {
    byId('activity').append(node('li', 'Event activity will appear here.'))
  }

  renderTasks()
}

function renderTasks() {
  if (!snapshot) return

  const { tasks, people } = snapshot
  const filter = byId('task-filter').value
  const query = byId('task-search').value.trim().toLowerCase()

  const ownerNames = new Map(
    people.map(person => [person.id, person.name])
  )

  const matches = tasks.filter(task => {
    let statusMatch = !filter

    if (filter === 'mine') {
      statusMatch = task.owner_id === actor.id
    } else if (filter === 'overdue') {
      statusMatch = isOverdue(task)
    } else if (filter) {
      statusMatch = task.status === filter
    }

    const searchable =
      task.title + ' ' + (ownerNames.get(task.owner_id) || '')

    return statusMatch && searchable.toLowerCase().includes(query)
  })

  byId('tasks').replaceChildren(
    ...matches.map(task => {
      const row = node('tr')
      const title = node('td')

      title.append(node('strong', task.title))

      if (isEssential(task)) {
        title.append(node('small', 'Essential'))
      }

      if (isOverdue(task)) {
        row.classList.add('overdue-row')
      }

      const owner = node(
        'td',
        ownerNames.get(task.owner_id) || 'Unassigned'
      )

      const priorityValue = task.priority || 'medium'
      const priority = node(
        'td',
        priorities[priorityValue] || 'Medium',
        'priority ' + priorityValue
      )

      const due = node('td', displayDay(task.due))
      const status = node('td')

      status.append(
        node('span', labels[task.status] || task.status, 'pill ' + task.status)
      )

      const details = node('td')
      const open = button('Open', () => showTask(task), 'quiet')

      open.setAttribute('aria-label', 'Open task ' + task.title)
      details.append(open)

      row.append(title, owner, priority, due, status, details)

      return row
    })
  )

  byId('empty').hidden = matches.length > 0
  byId('empty').textContent = tasks.length
    ? 'No tasks match these filters.'
    : 'This event has no tasks yet.'
}

function field(label, name, options = {}) {
  const {
    type = 'text',
    value = '',
    max,
    required = true,
    choices = []
  } = options

  const wrapper = node('label', label)

  const input = node(
    type === 'textarea' ? 'textarea' :
    type === 'select' ? 'select' : 'input'
  )

  if (type !== 'textarea' && type !== 'select') {
    input.type = type
  }

  input.name = name

  if (type === 'checkbox') {
    input.checked = Boolean(value)
  } else {
    input.value = value
  }

  input.required = required

  if (max) input.maxLength = max

  if (type === 'select') {
    for (const choice of choices) {
      const option = node('option', choice.label)
      option.value = choice.value
      input.append(option)
    }
  }

  wrapper.append(input)
  return wrapper
}

function setupEditor(title, contents, submitLabel, onSave) {
  byId('editor-title').textContent = title
  byId('editor-error').textContent = ''

  fields.replaceChildren(...contents)

  actions.replaceChildren(
    button(onSave ? 'Cancel' : 'Close', () => editor.close())
  )

  save = onSave

  if (onSave) {
    const submit = node('button', submitLabel, 'primary')
    submit.type = 'submit'
    actions.append(submit)
  }

  if (!editor.open) editor.showModal()
}

function showTask(task) {
  const person = snapshot.people.find(
    person => person.id === task.owner_id
  )

  const summary = [
    node('p', [
      labels[task.status] || task.status,
      person?.name || 'Unassigned',
      'Due ' + displayDay(task.due)
    ].join(' · '), 'task-meta'),

    node(
      'p',
      'Priority: ' + (priorities[task.priority] || 'Medium'),
      'task-meta'
    ),

    node('p', task.note || 'No update yet.', 'task-note')
  ]

  setupEditor(task.title, summary)

  if (task.status === 'approved') return

  const edit = (label, action, controls = [], ready = label) => {
    fields.append(button(label, () => {
      setupEditor(
        task.title,
        [...summary, ...controls],
        ready,
        async values => api('tasks/' + task.id, { ...values, action })
      )
    }, 'task-action'))
  }

  if (task.owner_id === actor.id && task.status !== 'submitted') {
    edit('Submit work', 'submitted', [
      field('Evidence link or note', 'note', {
        type: 'textarea',
        max: 1000
      })
    ], 'Submit for review')

    edit(
      task.status === 'blocked' ? 'Update blocker' : 'Mark blocked',
      'blocked',
      [
        field('What is blocking this task?', 'note', {
          type: 'textarea',
          max: 1000,
          value: task.status === 'blocked' ? task.note : ''
        })
      ],
      'Save blocker'
    )
  }
}

function report(error) {
  byId('notice').textContent = error.message
}

byId('login-form').addEventListener('submit', async event => {
  event.preventDefault()

  const submit = event.currentTarget.querySelector('button')
  const details = Object.fromEntries(new FormData(event.currentTarget))

  byId('login-error').textContent = ''
  submit.disabled = true

  try {
    await openWorkspace(await api('login', details))
  } catch (error) {
    byId('login-error').textContent = error.message
  } finally {
    submit.disabled = false
  }
})

byId('demo-accounts').addEventListener('click', event => {
  const id = event.target.dataset.account
  if (!id) return

  const form = byId('login-form')
  form.elements.email.value = id + '@club.test'
  form.elements.password.value = 'clubdesk-demo'
  form.requestSubmit()
})

byId('sign-out').addEventListener('click', async () => {
  try {
    await api('logout', {})
    showLogin()
  } catch (error) {
    report(error)
  }
})

byId('views').addEventListener('click', event => {
  if (event.target.dataset.view) showView(event.target.dataset.view)
})

byId('task-search').addEventListener('input', renderTasks)
byId('task-filter').addEventListener('change', renderTasks)

byId('close-editor').addEventListener('click', () => editor.close())

const assistant = byId('assistant')

byId('ask-ai').addEventListener('click', () => {
  const manager = canManage()

  byId('assistant-context').textContent =
    snapshot.event.title + (manager ? ' · Event planning' : ' · My tasks')

  byId('assistant-question').value = manager
    ? 'What should we do first to get this event ready?'
    : 'Break down my next task into simple steps.'

  byId('assistant-status').textContent = ''
  assistant.showModal()
})

byId('close-assistant').addEventListener('click', () => assistant.close())

byId('assistant-form').addEventListener('submit', event => {
  event.preventDefault()

  byId('assistant-status').textContent =
    'Couldn’t generate a suggestion. The planning assistant isn’t connected yet.'
})

byId('new-event').addEventListener('click', () => {
  setupEditor('New event', [
    field('Event name', 'title', { max: 90 }),
    field('Event date', 'day', { type: 'date' }),
    field('Event goal', 'goal', { type: 'textarea', max: 280 })
  ], 'Create event', values => api('events', values))
})

byId('new-task').addEventListener('click', () => {
  const id = eventId

  const members = snapshot.people.map(person => ({
    value: person.id,
    label: person.name + ' · ' + person.role
  }))

  setupEditor('Add task', [
    field('Task name', 'title', { max: 120 }),

    field('Assign to', 'owner_id', {
      type: 'select',
      choices: [
        { value: '', label: 'Select team member' },
        ...members
      ]
    }),

    field('Priority', 'priority', {
      type: 'select',
      value: 'medium',
      choices: [
        { value: 'high', label: 'High' },
        { value: 'medium', label: 'Medium' },
        { value: 'low', label: 'Low' }
      ]
    }),

    field('Due date', 'due', {
      type: 'date',
      value: snapshot.event.day
    }),

    field('Essential for event day', 'essential', {
      type: 'checkbox',
      required: false
    })
  ], 'Create task', values => api('events/' + id + '/tasks', {
    ...values,
    essential: Boolean(values.essential)
  }))
})

byId('editor-form').addEventListener('submit', async event => {
  event.preventDefault()
  if (!save) return

  const submit = actions.querySelector('[type=submit]')
  const cancel = actions.firstElementChild

  if (!submit) return

  byId('editor-error').textContent = ''

  submit.disabled = true
  byId('close-editor').disabled = true
  cancel.disabled = true

  try {
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))

    const essentialInput = form.elements.namedItem('essential')

    if (essentialInput) {
      values.essential = essentialInput.checked
    }

    const data = await save(values)

    if (data.event.id === eventId) {
      render(data)
    } else {
      await selectEvent(data.event.id, await api('events'), data)
    }

    editor.close()
  } catch (error) {
    byId('editor-error').textContent = error.message
  } finally {
    submit.disabled = false
    byId('close-editor').disabled = false
    cancel.disabled = false
  }
})

editor.addEventListener('cancel', event => {
  if (byId('close-editor').disabled) event.preventDefault()
})

setupInsights()

try {
  await openWorkspace(await api('session'))
} catch (error) {
  if (error.status === 401) {
    showLogin()
  } else {
    showLogin()
    byId('login-error').textContent = error.message
  }
}
