import { applicationDefault, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const LIST_LIMIT = 20;
// The shape of the ids Firestore generates. Anything else cannot be one of our quizzes,
// and some strings (such as "a/b") would make Firestore throw instead of finding nothing.
const ID_PATTERN = /^[A-Za-z0-9]{20}$/;

let db;

// Connect on first use, not on import, so tests and CI run without credentials
function quizzes() {
  db ??= getFirestore(initializeApp({ credential: applicationDefault() }));
  return db.collection("quizzes");
}

const toIso = (timestamp) => timestamp.toDate().toISOString();

export async function createQuiz({ title, sourceUrl, questions }) {
  const ref = await quizzes().add({
    title,
    sourceUrl: sourceUrl ?? null, // Firestore rejects undefined
    questions,
    questionCount: questions.length, // stored so the list does not have to read every question
    createdAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

export async function listQuizzes() {
  const snapshot = await quizzes()
    .orderBy("createdAt", "desc")
    .limit(LIST_LIMIT)
    .select("title", "questionCount", "createdAt")
    .get();

  return snapshot.docs.map((doc) => {
    const { title, questionCount, createdAt } = doc.data();
    return { id: doc.id, title, questionCount, createdAt: toIso(createdAt) };
  });
}

// Returns the full quiz, answers included, or null if there is no such quiz
export async function getQuiz(id) {
  if (!ID_PATTERN.test(id)) return null;

  const doc = await quizzes().doc(id).get();
  if (!doc.exists) return null;

  const { title, sourceUrl, questions, createdAt } = doc.data();
  return { id: doc.id, title, sourceUrl, questions, createdAt: toIso(createdAt) };
}
