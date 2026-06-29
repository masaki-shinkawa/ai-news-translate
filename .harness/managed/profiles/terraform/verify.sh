#!/bin/sh
set -eu

if ! command -v terraform >/dev/null 2>&1; then
  echo "警告: terraform が見つからないため Terraform checks を skip します。" >&2
  exit 0
fi

echo "==> terraform fmt -check -recursive"
terraform fmt -check -recursive

if [ -d .terraform ]; then
  echo "==> terraform validate"
  terraform validate
else
  echo "警告: .terraform がないため terraform validate を skip します。必要なら terraform init 後に実行してください。" >&2
fi
