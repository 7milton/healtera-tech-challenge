#!/bin/sh
set -e

QUEUE_NAME=${TWO_FACTOR_QUEUE_NAME:-two-factor-challenges}

echo "Creating SQS queue: ${QUEUE_NAME}"
if [ -n "$QUEUE_NAME" ]; then
  awslocal sqs create-queue --queue-name "$QUEUE_NAME" >/dev/null
fi
