import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { postJson } from '../api.js'

const DRAFT_KEY = 'quizDraft'
// The API refuses anything above these limits
const MAX_TITLE_LENGTH = 300
const MAX_QUESTIONS = 50

// React needs a stable key per question, so that deleting one doesn't mix up the others
let lastKey = 0
const withKey = (question) => ({ ...question, key: ++lastKey })

const blankQuestion = () =>
  withKey({ question: '', options: ['', '', '', ''], answerIndex: null, explanation: '' })

const isText = (value) => typeof value === 'string'

// Checks everything this page reads, because a missing field would crash it
const isDraft = (draft) =>
  isText(draft?.title) &&
  Array.isArray(draft.questions) &&
  draft.questions.every(
    (q) =>
      isText(q?.question) &&
      isText(q.explanation) &&
      Array.isArray(q.options) &&
      q.options.length === 4 &&
      q.options.every(isText),
  )

function loadDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY))
    return isDraft(draft) ? { ...draft, questions: draft.questions.map(withKey) } : null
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

  for (const [i, { question, options, answerIndex, explanation }] of questions.entries()) {
    const name = `Question ${i + 1}`
    if (isBlank(question)) return `${name} has no question text.`
    if (options.some(isBlank)) return `${name} needs text in all 4 options.`
    if (answerIndex === null) return `${name} has no correct answer selected.`
    if (isBlank(explanation)) return `${name} needs an explanation.`
  }
  return ''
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
          // The key only matters to this page, so leave it out
          questions: questions.map(({ question, options, answerIndex, explanation }) => ({
            question,
            options,
            answerIndex,
            explanation,
          })),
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
          <button
            type="button"
            disabled={questions.length >= MAX_QUESTIONS}
            onClick={() => updateDraft({ questions: [...questions, blankQuestion()] })}
          >
            Add question
          </button>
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

function QuestionEditor({ number, question, onChange, onDelete }) {
  const { key, options, answerIndex, explanation } = question

  return (
    <section className="question" aria-label={`Question ${number}`}>
      <div className="question-header">
        <h2>Question {number}</h2>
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
        <legend>Options (select the correct one)</legend>
        {options.map((option, i) => (
          <div className="option" key={i}>
            <input
              type="radio"
              name={`answer-${key}`}
              aria-label={`Option ${i + 1} is correct`}
              checked={answerIndex === i}
              onChange={() => onChange({ answerIndex: i })}
            />
            <input
              aria-label={`Option ${i + 1}`}
              value={option}
              onChange={(event) => onChange({ options: options.with(i, event.target.value) })}
            />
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
