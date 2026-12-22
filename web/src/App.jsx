import { Link, Route, Routes } from 'react-router'
import Create from './pages/Create.jsx'
import Quizzes from './pages/Quizzes.jsx'
import Review from './pages/Review.jsx'
import TakeQuiz from './pages/TakeQuiz.jsx'

export default function App() {
  return (
    <>
      <header className="site-header">
        <nav className="column" aria-label="Main">
          <Link to="/">Create</Link>
          <Link to="/quizzes">All quizzes</Link>
        </nav>
      </header>
      <main className="column">
        <Routes>
          <Route path="/" element={<Create />} />
          <Route path="/review" element={<Review />} />
          <Route path="/quiz/:id" element={<TakeQuiz />} />
          <Route path="/quizzes" element={<Quizzes />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  )
}

function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p>
        <Link to="/">Create a quiz</Link>
      </p>
    </>
  )
}
