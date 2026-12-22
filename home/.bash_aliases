HISTSIZE=500000
HISTFILESIZE=5000000
PROMPT_DIRTRIM=3

export DEBIAN_FRONTEND=noninteractive
export TZ=Asia/Tokyo

[[ $(uname -s) == "Linux" ]] && alias ps='ps auxf'
[[ $(uname -s) == "Darwin" ]] && alias ps='ps aux -o ppid'

bash-ps1() {
  PS1="\[\e]0;\u@\h: \w\a\]┌──${debian_chroot:+($debian_chroot)}\[\033[01;34m\]\u@\h\[\033[00m\] \[\033[01;34m\]\w\[\033[00m\]
└─\$ "
  # Green
  [[ "$(uname -n)" == noble ]] && PS1="\[\e]0;\u@\h: \w\a\]┌──${debian_chroot:+($debian_chroot)}\[\033[01;36m\]\u@\h\[\033[00m\] \[\033[01;34m\]\w\[\033[00m\]
└─\$ "
  # Yellow
  [[ "$(uname -n)" == bookworm ]] && PS1="\[\e]0;\u@\h: \w\a\]┌──${debian_chroot:+($debian_chroot)}\[\033[01;33m\]\u@\h\[\033[00m\] \[\033[01;34m\]\w\[\033[00m\]
└─\$ "
  [[ "$(uname -n)" == trixie ]] && PS1="\[\e]0;\u@\h: \w\a\]┌──${debian_chroot:+($debian_chroot)}\[\033[01;33m\]\u@\h\[\033[00m\] \[\033[01;34m\]\w\[\033[00m\]
└─\$ "
  [[ -f "typescript" ]] && PS1="\[\e]0;\u@\h: \w\a\]┌──${debian_chroot:+($debian_chroot)}\[\033[01;33m\]prompt\[\033[00m\] \[\033[01;34m\]\w\[\033[00m\]
└─\$ "
  [[ "$(uname -n)" == dark ]] && PS1="\[\e]0;\u@\h: \w\a\]┌──${debian_chroot:+($debian_chroot)}\[\033[01;30m\]\u@\h\[\033[00m\] \[\033[01;34m\]\w\[\033[00m\]
└─\$ "
  [[ $(mount -v | head -1 | grep "overlay on" | wc -l) == 0 ]] || PS1="\[\e]0;\u@\h: \w\a\]┌──${debian_chroot:+($debian_chroot)}\[\033[01;35m\]\u@\h\[\033[00m\] \[\033[01;32m\]\w\[\033[00m\]
└─\$ "
}
[[ "$SHELL_ON" != "zsh" ]] && bash-ps1

[[ $(uname -s) == "Darwin" ]] && PATH="$(brew --prefix coreutils)/libexec/gnubin:$PATH"
PATH="$PATH:$HOME/bin:$HOME/.local/bin"
PATH="$PATH:$HOME/node_modules/.bin"
[[ -d "$HOME/.deta/bin" ]] && PATH="$HOME/.deta/bin:$PATH"
if type compdef &> /dev/null; then
  compdef _gnu_generic aws
elif type complete &> /dev/null; then
  complete -C aws_completer aws
fi

alias pip='echo Use pipx instead!'
alias ul='less_with_unbuffer'
alias diff='colordiff'
alias rsync='rsync -tlrHhPzv --delete'
alias netstat='sudo netstat -anptu'
alias lsof='sudo lsof -Pan -i tcp -i udp'
alias ss='sudo ss -tunlp'
[[ $(uname -s) == "Linux" ]] && alias df='df -x"squashfs"'

alias kube-production='ln -sfn kind-config-production $HOME/.kube/config'
alias kube-staging='ln -sfn kind-config-staging $HOME/.kube/config'
alias kube-development='ln -sfn kind-config-development $HOME/.kube/config'
alias kube-gke='ln -sfn gke-config $HOME/.kube/config'
alias kube-eks='ln -sfn eks-config $HOME/.kube/config'
alias kube-aks='ln -sfn aks-config $HOME/.kube/config'

alias d-node='docker run --rm -v $(pwd):/home/node/app -u $(id -u):$(id -g) --workdir /home/node/app -it node:lts-buster-slim'
alias d-nodejs='docker run --rm -v $(pwd):/home/node/app -u $(id -u):$(id -g) --workdir /home/node/app --entrypoint /bin/bash -it node:lts-buster-slim'
alias MP4Box='docker run --rm -it -v $(pwd):/work -u $(id -u):$(id -g) jobscale/mp4box'
alias ffmpeg='docker run --rm -it -v $(pwd):/work -u $(id -u):$(id -g) --entrypoint /usr/local/bin/ffmpeg jobscale/mp4box'
alias ffprobe='docker run --rm -it -v $(pwd):/work -u $(id -u):$(id -g) --entrypoint /usr/local/bin/ffprobe jobscale/mp4box'
alias qt-faststart='docker run --rm -it -v $(pwd):/work -u $(id -u):$(id -g) --entrypoint /usr/local/bin/qt-faststart jobscale/mp4box'

[[ -d "$HOME/.bin/android-studio/gradle/gradle-5.1.1/bin" ]] && GPATH="$HOME/.bin/android-studio/gradle/gradle-5.1.1/bin" && PATH="$PATH:$GPATH"
[[ -d "$HOME/Android/Sdk" ]] && ANDROID_HOME="$HOME/Android/Sdk" && PATH="$PATH:$ANDROID_HOME/tools:$ANDROID_HOME/platform-tools"

[[ -s "$HOME/.bash_scripts" ]] && . "$HOME/.bash_scripts"
[[ -s "$HOME/.bash_local" ]] && . "$HOME/.bash_local"

if [[ "$(which sudo 2> /dev/null)" == "" ]]; then
  alias sudo=''
fi

[[ "${DISPLAY}" == "" ]] && DISPLAY='localhost:0.0'

setFW() {
  sudo iptables -F INPUT
  sudo iptables -I INPUT -p icmp -i ext_if ! -s 49.135.0.0/16 -j DROP
  sudo iptables -A INPUT -p icmp -s 49.135.0.0/16 -j ACCEPT
  sudo iptables -A INPUT -p icmp -j DROP
}
# which sudo && which sudo iptables && setFW

realIp=$(http_proxy= curl -s -m 1 inet-ip.info/ip | sed -e 's/,.*//')
if [[ "$realIp" == "111.237.80.34" ]]
then
  export http_proxy=proxy.jp.jsx.jp:443
  export https_proxy=proxy.jp.jsx.jp:443
  echo "set internal proxy"
else
  echo "not set proxy"
  command -v ip >/dev/null && ip n show 172.16.6.0/24
fi

notification() {
  echo TERM_PROGRAM=$TERM_PROGRAM
  if [[ "$TERM_PROGRAM" == vscode ]]; then return; fi
  if [[ "$TERM_PROGRAM" == tmux ]]; then return; fi
  TIMEOUT=1 CHANNEL="secure" post-slack "Logged in $(id -un)@$(uname -n)"
}
notification
