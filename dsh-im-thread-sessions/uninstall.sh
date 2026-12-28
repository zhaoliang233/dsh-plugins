#!/usr/bin/env bash
set -euo pipefail

DSH_PROFILE="${DSH_PROFILE:-web}"

echo "== dsh-im-thread-sessions 卸载 =="
dsh plugin --profile "$DSH_PROFILE" remove dsh-im-thread-sessions --config.minimumReleaseAge=0

echo "插件已从 profile 移除；不会修改会话记录或机器人配置。"
