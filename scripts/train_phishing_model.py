import json
import re
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline


ROOT = Path(__file__).resolve().parent.parent
DATASET_PATH = ROOT / "data" / "phishing_dataset.json"
MODEL_OUT_PATH = ROOT / "src" / "data" / "phishing_model.json"


def normalize_text(text: str) -> str:
    text = text.lower()
    text = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", text)
    text = re.sub(r"[أإآ]", "ا", text)
    text = text.replace("ى", "ي")
    text = re.sub(r"[^a-z0-9\u0621-\u064A\u0660-\u0669\s]", " ", text)
    return text


def tokenize_words(text: str) -> list[str]:
    clean = normalize_text(text)
    return [w for w in clean.split() if len(w) > 1]


def build_pipeline(c_value: float = 5.0) -> Pipeline:
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    tokenizer=tokenize_words,
                    token_pattern=None,
                    lowercase=False,
                    ngram_range=(1, 2),
                    sublinear_tf=True,
                    norm="l2",
                    smooth_idf=True,
                    use_idf=True,
                ),
            ),
            (
                "clf",
                LogisticRegression(
                    C=c_value,
                    max_iter=2000,
                    random_state=42,
                ),
            ),
        ]
    )


def main() -> None:
    dataset = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    texts = [row["text"] for row in dataset]
    labels = np.array([int(row["label"]) for row in dataset])
    langs = [row["lang"] for row in dataset]

    en_count = sum(1 for lang in langs if lang == "en")
    ar_count = sum(1 for lang in langs if lang == "ar")
    phish_count = int(labels.sum())
    legit_count = int(len(labels) - phish_count)

    # 5-fold Stratified Cross-Validation for honest generalization metrics
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    oof_probs = np.zeros(len(texts), dtype=float)
    oof_preds = np.zeros(len(texts), dtype=int)

    for train_idx, val_idx in skf.split(texts, labels):
        x_train = [texts[i] for i in train_idx]
        y_train = labels[train_idx]
        x_val = [texts[i] for i in val_idx]

        fold_pipe = build_pipeline(c_value=5.0)
        fold_pipe.fit(x_train, y_train)
        oof_probs[val_idx] = fold_pipe.predict_proba(x_val)[:, 1]
        oof_preds[val_idx] = fold_pipe.predict(x_val)

    cv_metrics = {
        "cvFolds": 5,
        "accuracy": round(float(accuracy_score(labels, oof_preds)), 4),
        "precision": round(float(precision_score(labels, oof_preds)), 4),
        "recall": round(float(recall_score(labels, oof_preds)), 4),
        "f1Score": round(float(f1_score(labels, oof_preds)), 4),
        "rocAuc": round(float(roc_auc_score(labels, oof_probs)), 4),
        "englishSamples": en_count,
        "arabicSamples": ar_count,
        "phishingSamples": phish_count,
        "legitimateSamples": legit_count,
    }

    # Train final model on full dataset
    final_pipe = build_pipeline(c_value=5.0)
    final_pipe.fit(texts, labels)
    vectorizer: TfidfVectorizer = final_pipe.named_steps["tfidf"]
    clf: LogisticRegression = final_pipe.named_steps["clf"]

    vocab = {str(k): int(v) for k, v in sorted(vectorizer.vocabulary_.items(), key=lambda x: x[1])}
    idf = [float(x) for x in vectorizer.idf_.tolist()]
    coefficients = [float(x) for x in clf.coef_[0].tolist()]
    intercept = float(clf.intercept_[0])

    artifact = {
        "modelVersion": "TF-IDF-LogReg-v2.0-Bilingual",
        "trainedSamples": len(texts),
        "numFeatures": len(vocab),
        "supportedLanguages": ["en", "ar"],
        "intercept": intercept,
        "evaluation": cv_metrics,
        "vocabulary": vocab,
        "idf": idf,
        "coefficients": coefficients,
    }

    MODEL_OUT_PATH.write_text(json.dumps(artifact, ensure_ascii=False), encoding="utf-8")
    print(f"Trained bilingual model on {len(texts)} samples (EN={en_count}, AR={ar_count})")
    print(f"Features: {len(vocab)}, Intercept: {intercept:.6f}")
    print(f"5-Fold CV Metrics: {json.dumps(cv_metrics, indent=2)}")


if __name__ == "__main__":
    main()
