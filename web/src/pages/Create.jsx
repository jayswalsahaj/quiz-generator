import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { postJson } from '../api.js'
import { QUESTION_TYPES } from '../questionTypes.js'

export default function Create() {
  const [tab, setTab] = useState('url')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [count, setCount] = useState(10)
  const [types, setTypes] = useState(['mcq'])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const request = useRef(null)

  // Cancel the request if the user leaves the page, so it can't pull them to /review later
  useEffect(() => () => request.current?.abort(), [])

  function selectTab(name) {
    setTab(name)
    setError('')
  }

  function toggleType(value) {
    setTypes(types.includes(value) ? types.filter((type) => type !== value) : [...types, value])
    setError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (types.length === 0) {
      setError('Tick at least one question type.')
      return
    }

    const controller = new AbortController()
    request.current = controller
    setError('')
    setLoading(true)

    try {
      // Send only the visible tab's field: the API prefers text when it gets both
      const source = tab === 'url' ? { url: url.trim() } : { text }
      const { title, sourceUrl, questions } = await postJson(
        '/api/generate',
        { ...source, count, types },
        controller.signal,
      )
      sessionStorage.setItem('quizDraft', JSON.stringify({ title, sourceUrl, questions }))
      navigate('/review')
    } catch (err) {
      if (controller.signal.aborted) return
      setError(err.message)
      setLoading(false)
    }
  }

  return (
    <>
      <h1>Create a quiz</h1>
      <p>Turn an article into quiz questions you can edit and share.</p>

      <form onSubmit={handleSubmit}>
        {/* A disabled fieldset disables every control inside it */}
        <fieldset disabled={loading}>
          <div className="tabs" role="group" aria-label="Quiz source">
            <button type="button" aria-pressed={tab === 'url'} onClick={() => selectTab('url')}>
              From a link
            </button>
            <button type="button" aria-pressed={tab === 'text'} onClick={() => selectTab('text')}>
              Paste text
            </button>
          </div>

          {tab === 'url' ? (
            <label>
              Article link
              <input
                type="url"
                required
                placeholder="https://example.com/article"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
          ) : (
            <label>
              Article text (at least 300 characters)
              <textarea
                required
                rows={12}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </label>
          )}

          <label>
            Number of questions
            <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
            </select>
          </label>

          <fieldset className="options">
            <legend>Question types (tick at least one)</legend>
            {QUESTION_TYPES.map(({ value, label }) => (
              <label className="choice" key={value}>
                <input
                  type="checkbox"
                  checked={types.includes(value)}
                  onChange={() => toggleType(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>

          <button type="submit" className="primary">
            Generate
          </button>
        </fieldset>
      </form>

      {loading && (
        <p className="status" role="status">
          Reading the page and writing questions… this can take 20–40 seconds
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
