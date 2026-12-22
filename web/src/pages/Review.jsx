import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { postJson } from '../api.js'
import { QUESTION_TYPES, toggleIndex } from '../questionTypes.js'

const DRAFT_KEY = 'quizDraft'
// The API refuses anything above these limits
const MAX_TITLE_LENGTH = 300
const MAX_QUESTIONS = 50

// React needs a stable key per question, so that deleting one doesn't mix up the others
let lastKey = 0
const withKey = (question) => ({ ...question, key: ++lastKey })

const blankQuestion = (type) =>
  withKey({
    type,
    question: '',
    options: type === 'truefalse' ? ['True', 'False'] : ['', '', '', ''],
    ...(type === 'multi' ? { answerIndexes: [] } : { answerIndex: null }),
    explanation: '',
  })

// A draft saved before there were question types holds only multiple-choice questions
const withType = (question) => ({ type: 'mcq', ...question })

const isText = (value) => typeof value === 'string'

// Checks everything this page reads, because a missing field would crash it
const isDraft = (draft) =>
  isText(draft?.title) && Array.isArray(draft.questions) && draft.questions.every(isQuestion)

const isQuestion = (q) =>
  QUESTION_TYPES.some(({ value }) => value === (q?.type ?? 'mcq')) &&
  isText(q?.question) &&
  isText(q.explanation) &&
  Array.isArray(q.options) &&
  q.options.length === (q.type === 'truefalse' ? 2 : 4) &&
  q.options.every(isText) &&
  (q.type !== 'multi' || Array.isArray(q.answerIndexes))

function loadDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY))
    return isDraft(draft) ? { ...draft, questions: draft.questions.map(withType).map(withKey) } : null
  } catch {
    return null // a damaged draft counts as no draft
  }
}

// Returns the first problem that stops the quiz from being published, or '' if there is none
function findProblem({ title, questions }) {
  const isBlank = (text) => !text.trim()

  if (isBlank(title)) return 'Give the quiz a title.'
  if (title.trim().length > MAX_TITLE_LENGTH) {
    return `The title can be at most ${MAX_TITLE_LENGTH} characters long.`
  }
  if (questions.length === 0) return 'Add at least one question.'
  if (questions.length > MAX_QUESTIONS) return `A quiz can have at most ${MAX_QUESTIONS} questions.`

  for (const [i, q] of questions.entries()) {
    const { type, question, options, answerIndex, answerIndexes, explanation } = q
    const name = `Question ${i + 1}`
    if (isBlank(question)) return `${name} has no question text.`
    if (options.some(isBlank)) return `${name} needs text in all 4 options.`
    if (type === 'multi') {
      if (answerIndexes.length < 2 || answerIndexes.length > 3) {
        return `${name}: tick 2 or 3 correct answers.`
      }
    } else if (answerIndex === null) {
      return `${name} has no correct answer selected.`
    }
    if (isBlank(explanation)) return `${name} needs an explanation.`
  }
  return ''
}

// The key only matters to this page, so leave it out
function toApiQuestion({ type, question, options, answerIndex, answerIndexes, explanation }) {
  const answer = type === 'multi' ? { answerIndexes } : { answerIndex }
  return { type, question, options, ...answer, explanation }
}

export default function Review() {
  const [draft, setDraft] = useState(loadDraft)
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState('')
  const [quizId, setQuizId] = useState(null)
  const request = useRef(null)

  // Save every edit, so a page refresh loses nothing
  useEffect(() => {
    if (!draft) return
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      // Storage is full or blocked. Editing and publishing still work without the saved copy
    }
  }, [draft])

  // Ignore the answer if the user leaves the page while publishing
  useEffect(() => () => request.current?.abort(), [])

  if (quizId) return <Published id={quizId} />

  if (!draft) {
    return (
      <>
        <h1>Review</h1>
        <p>There is no quiz to review yet.</p>
        <p>
          <Link to="/">Create a quiz</Link>
        </p>
      </>
    )
  }

  const { title, questions } = draft

  function updateDraft(changes) {
    setDraft({ ...draft, ...changes })
    setError('')
  }

  function updateQuestion(key, changes) {
    updateDraft({ questions: questions.map((q) => (q.key === key ? { ...q, ...changes } : q)) })
  }

  async function publish() {
    const problem = findProblem(draft)
    setError(problem)
    if (problem) return

    const controller = new AbortController()
    request.current = controller
    setPublishing(true)

    try {
      const { id } = await postJson(
        '/api/quizzes',
        {
          title,
          sourceUrl: draft.sourceUrl,
          questions: questions.map(toApiQuestion),
        },
        controller.signal,
      )
      sessionStorage.removeItem(DRAFT_KEY)
      setQuizId(id)
    } catch (err) {
      if (controller.signal.aborted) return
      setError(err.message)
      setPublishing(false)
    }
  }

  return (
    <>
      <h1>Review</h1>
      <p>Check the questions, fix anything that looks wrong, then publish.</p>

      {/* Not a <form>: pressing Enter in a text box must not publish the quiz */}
      <fieldset disabled={publishing}>
        <label>
          Quiz title
          <input value={title} onChange={(event) => updateDraft({ title: event.target.value })} />
        </label>

        {questions.map((question, i) => (
          <QuestionEditor
            key={question.key}
            number={i + 1}
            question={question}
            onChange={(changes) => updateQuestion(question.key, changes)}
            onDelete={() =>
              updateDraft({ questions: questions.filter((q) => q.key !== question.key) })
            }
          />
        ))}

        <div className="actions">
          <AddQuestion
            disabled={questions.length >= MAX_QUESTIONS}
            onAdd={(type) => updateDraft({ questions: [...questions, blankQuestion(type)] })}
          />
          <button type="button" className="primary" onClick={publish}>
            {publishing ? 'Publishing…' : 'Publish quiz'}
          </button>
        </div>
      </fieldset>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

// A button that opens a small menu to pick the type of the new question
function AddQuestion({ disabled, onAdd }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef(null)

  function close() {
    setOpen(false)
    toggle.current.focus() // the menu is about to disappear, so keep the keyboard's place
  }

  return (
    <div
      className="add-question"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') close()
      }}
    >
      <button
        type="button"
        ref={toggle}
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Add question {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="add-question-menu" role="group" aria-label="Type of the new question">
          {QUESTION_TYPES.map(({ value, label }) => (
            <button
              type="button"
              key={value}
              onClick={() => {
                onAdd(value)
                close()
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function QuestionEditor({ number, question, onChange, onDelete }) {
  const { key, type, options, answerIndex, answerIndexes, explanation } = question
  const isMulti = type === 'multi'
  const typeLabel = QUESTION_TYPES.find(({ value }) => value === type).label

  return (
    <section className="question" aria-label={`Question ${number}`}>
      <div className="question-header">
        <h2>
          Question {number} <span className="question-type">{typeLabel}</span>
        </h2>
        <button type="button" aria-label={`Delete question ${number}`} onClick={onDelete}>
          Delete
        </button>
      </div>

      <label>
        Question text
        <textarea
          rows={2}
          value={question.question}
          onChange={(event) => onChange({ question: event.target.value })}
        />
      </label>

      <fieldset className="options">
        <legend>Options ({isMulti ? 'tick the 2 or 3 correct ones' : 'select the correct one'})</legend>
        {options.map((option, i) => (
          <div className="option" key={i}>
            <input
              type={isMulti ? 'checkbox' : 'radio'}
              name={`answer-${key}`}
              aria-label={type === 'truefalse' ? option : `Option ${i + 1} is correct`}
              checked={isMulti ? answerIndexes.includes(i) : answerIndex === i}
              onChange={() =>
                onChange(
                  isMulti ? { answerIndexes: toggleIndex(answerIndexes, i) } : { answerIndex: i },
                )
              }
            />
            {type === 'truefalse' ? (
              <span>{option}</span>
            ) : (
              <input
                aria-label={`Option ${i + 1}`}
                value={option}
                onChange={(event) => onChange({ options: options.with(i, event.target.value) })}
              />
            )}
          </div>
        ))}
      </fieldset>

      <label>
        Explanation
        <textarea
          rows={2}
          value={explanation}
          onChange={(event) => onChange({ explanation: event.target.value })}
        />
      </label>
    </section>
  )
}

function Published({ id }) {
  const [copyStatus, setCopyStatus] = useState('')
  const navigate = useNavigate()
  const link = `${window.location.origin}/quiz/${id}`

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopyStatus('Link copied.')
    } catch {
      // The browser can refuse access to the clipboard
      setCopyStatus('Could not copy. Select the link and copy it yourself.')
    }
  }

  return (
    <>
      <h1>Quiz published</h1>
      <div className="success">
        <label>
          Share this link
          <input readOnly value={link} onFocus={(event) => event.target.select()} />
        </label>
        <div className="actions">
          <button type="button" onClick={copyLink}>
            Copy link
          </button>
          <button type="button" className="primary" onClick={() => navigate(`/quiz/${id}`)}>
            Open quiz
          </button>
        </div>
        <p role="status">{copyStatus}</p>
      </div>
    </>
  )
}
