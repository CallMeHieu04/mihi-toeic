"""Normalize choice labels in the same way as lib/choices.js."""
import re

LABEL = re.compile(r'^(?:\(\s*([A-E])\s*\)|([A-E])[).:]|([A-E])$)\s*', re.I)


def parse_choices(card):
    answer = card.get('answer') or {}
    raw = card.get('choices') or []
    if not raw:
        texts = (answer.get('texts') or []) + (answer.get('choices') or [])
        raw = [{'content': text, 'isCorrect': i == 0} for i, text in enumerate(texts)]
    choices = []
    for option in raw:
        content = option.get('content') or ''
        text = str(content).strip()
        match = LABEL.match(text)
        label = next(filter(None, match.groups())).upper() if match else ''
        choices.append({
            'letter': label,
            'text': text[match.end():] if match else text,
            'raw': content,
            'isCorrect': bool(option.get('isCorrect'))
        })
    if {c['letter'] for c in choices} != {chr(65 + i) for i in range(len(choices))}:
        for i, choice in enumerate(choices):
            choice['letter'] = chr(65 + i)
    correct = next((c['letter'] for c in choices if c['isCorrect']), '')
    return choices, correct
