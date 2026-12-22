import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { getJson, postJson } from '../api.js'
import { toggleIndex } from '../questionTypes.js'

export default function TakeQuiz() {
  const { id } = useParams()
  // The key makes React start afresh when the link changes to another quiz
  return <QuizLoader key={id} id={id} />
}

function QuizLoader({ id }) {
  const [quiz, setQuiz] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    getJson(`/api/quizzes/${encodeURIComponent(id)}`, controller.signal)
      .then(setQuiz)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err)
      })
    return () => controller.abort()
  }, [id])

  if (error?.status === 404) {
    return (
      <>
        <h1>Quiz not found</h1>
        <p>Check that the link is complete, or pick another quiz.</p>
        <p>
          <Link to="/quizzes">See all quizzes</Link>
        </p>
      </>
    )
  }

  if (error) {
    return (
      <>
        <h1>Could not load the quiz</h1>
        <p className="error" role="alert">
          {error.message}
        </p>
      </>
    )
  }

  if (!quiz) {
    return (
      <p className="status" role="status">
        Loading the quiz…
      </p>
    )
  }

  return <Quiz quiz={quiz} />
}

function Quiz({ quiz }) {
  const { id, title, questions } = quiz
  const noAnswers = () => questions.map(() => null)

  const [answers, setAnswers] = useState(noAnswers) // per question: null, the chosen option index, or a list of them for multi
  const [result, setResult] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)

  // Ignore the answer if the user leaves the page while submitting
  useEffect(() => () => request.current?.abort(), [])

  const answeredCount = answers.filter((answer) => answer !== null).length

  function toggleOption(i, option) {
    const picked = toggleIndex(answers[i] ?? [], option)
    // With nothing ticked the question counts as unanswered again
    setAnswers(answers.with(i, picked.length > 0 ? picked : null))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const controller = new AbortController()
    request.current = controller
    setError('')
    setSubmitting(true)

    try {
      setResult(await postJson(`/api/quizzes/${id}/submit`, { answers }, controller.signal))
      window.scrollTo(0, 0)
    } catch (err) {
      if (controller.signal.aborted) return
      setError(err.message)
    }
    setSubmitting(false)
  }

  function tryAgain() {
    setAnswers(noAnswers())
    setResult(null)
    window.scrollTo(0, 0)
  }

  if (result) {
    return <Results quiz={quiz} answers={answers} result={result} onTryAgain={tryAgain} />
  }

  return (
    <>
      <h1>{title}</h1>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={submitting}>
          {questions.map(({ type, question, options }, i) => (
            <fieldset
              className="question"
              key={i}
              aria-describedby={type === 'multi' ? `hint-${i}` : undefined}
            >
              <legend>
                {i + 1}. {question}
              </legend>
              {type === 'multi' && (
                <p className="hint" id={`hint-${i}`}>
                  Select all that apply
                </p>
              )}
              {options.map((option, j) => (
                <label className="choice" key={j}>
                  {type === 'multi' ? (
                    <input
                      type="checkbox"
                      checked={answers[i]?.includes(j) ?? false}
                      onChange={() => toggleOption(i, j)}
                    />
                  ) : (
                    <input
                      type="radio"
                      name={`question-${i}`}
                      checked={answers[i] === j}
                      onChange={() => setAnswers(answers.with(i, j))}
                    />
                  )}
                  {option}
                </label>
              ))}
            </fieldset>
          ))}

          <p>
            {answeredCount} of {questions.length} answered
          </p>
          <button type="submit" className="primary" disabled={answeredCount < questions.length}>
            {submitting ? 'Submitting…' : 'Submit'}
          </button>
        </fieldset>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

// Lists the text of one chosen option, or of several for a multi question
function OptionList({ options, indexes }) {
  if (!Array.isArray(indexes)) return <span>{options[indexes]}</span>
  return (
    <ul>
      {indexes.map((index) => (
        <li key={index}>{options[index]}</li>
      ))}
    </ul>
  )
}

function Results({ quiz, answers, result, onTryAgain }) {
  return (
    <>
      <h1>{quiz.title}</h1>
      <p className="score" role="status">
        You scored{' '}
        <strong>
          {result.score} / {result.total}
        </strong>
      </p>

      {quiz.questions.map(({ type, question, options }, i) => {
        const { correct, answerIndex, answerIndexes, explanation } = result.results[i]
        return (
          <section className="question" key={i}>
            <h2>
              {i + 1}. {question}
            </h2>
            <p className={correct ? 'verdict correct' : 'verdict wrong'}>
              {correct ? '✓ Correct' : '✗ Wrong'}
            </p>
            {!correct && (
              <div className="answer">
                {type === 'multi' ? 'Your answers: ' : 'Your answer: '}
                <OptionList options={options} indexes={answers[i]} />
              </div>
            )}
            <div className="answer right">
              {type === 'multi' ? 'Right answers: ' : 'Right answer: '}
              <OptionList options={options} indexes={answerIndexes ?? answerIndex} />
            </div>
            <p>{explanation}</p>
          </section>
        )
      })}

      <button type="button" className="primary" onClick={onTryAgain}>
        Try again
      </button>
    </>
  )
}
