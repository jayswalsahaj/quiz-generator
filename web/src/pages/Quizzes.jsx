import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { getJson } from '../api.js'

const formatDate = (isoDate) =>
  new Date(isoDate).toLocaleDateString(undefined, { dateStyle: 'medium' })

export default function Quizzes() {
  const [quizzes, setQuizzes] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    getJson('/api/quizzes', controller.signal)
      .then(setQuizzes)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message)
      })
    return () => controller.abort()
  }, [])

  return (
    <>
      <h1>All quizzes</h1>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : !quizzes ? (
        <p className="status" role="status">
          Loading quizzes…
        </p>
      ) : quizzes.length === 0 ? (
        <p>
          No quizzes yet. <Link to="/">Create the first one</Link>
        </p>
      ) : (
        <ul className="quiz-list">
          {quizzes.map(({ id, title, questionCount, createdAt }) => (
            <li key={id}>
              <Link to={`/quiz/${id}`}>{title}</Link>
              <span>
                {questionCount} {questionCount === 1 ? 'question' : 'questions'} ·{' '}
                <time dateTime={createdAt}>{formatDate(createdAt)}</time>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
