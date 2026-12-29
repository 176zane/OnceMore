// 再来一滴：界面、音效、成绩和主循环。依赖 game.js / scene.js。
(function () {
  var TASKS = ['洗碗', '遛狗', '买奶茶', '倒垃圾', '按摩十分钟', '请吃饭']
  var STORAGE_KEY = 'once-more:stats:1'
  var STORAGE_MIN_CLIENT_VERSION = 9460
  var KEEP_SCREEN_MIN_CLIENT_VERSION = 9550
  var VIBRATE_MIN_CLIENT_VERSION = 9500

  var stage = document.getElementById('game')
  var action = document.getElementById('action')
  var menu = document.getElementById('menu')
  var sound = document.getElementById('sound')
  var options = document.getElementById('options')
  var title = document.getElementById('title')
  var tip = document.getElementById('tip')
  var score = document.getElementById('score')
  var turn = document.getElementById('turn')
  var tease = document.getElementById('tease')
  var canvas = stage.querySelector('canvas')
  var dropAudio = document.getElementById('drop-audio')
  var spillAudio = document.getElementById('spill-audio')

  var stats = { streak: 0, best: 0 }
  var game = createGame('solo')
  var task = TASKS[0]
  var selectedMode = 'solo'
  var selectedTask = task
  var lastFrame
  var time = 0
  var demoTime = 0
  var demo = true
  var recorded = false
  var draw = null
  // 默认开声。第一次点按只负责解锁，不改这个偏好。
  var soundOn = true
  var audioUnlocked = false
  var soundError = false
  var menuOpen = false

  function readBuildVersion(launchOptions) {
    var miniToolEnv = launchOptions && launchOptions.miniToolEnv
    var value = miniToolEnv && miniToolEnv.buildVersion
    if (typeof value !== 'number' && typeof value !== 'string') return null
    if (!/^[1-9]\d{6,}$/.test(String(value))) return null
    var version = Number(value)
    return Number.isSafeInteger(version) ? version : null
  }

  function getClientVersion(buildVersion) {
    return Number.isSafeInteger(buildVersion) && buildVersion > 0
      ? Math.floor(buildVersion / 1000) : null
  }

  function isClientVersionAtLeast(buildVersion, minimumClientVersion) {
    var clientVersion = getClientVersion(buildVersion)
    return clientVersion !== null && clientVersion >= minimumClientVersion
  }

  function getBuildVersion() {
    var xhs = window.xhs
    var syncBuildVersion = readBuildVersion(xhs && xhs.launchOptions)
    if (syncBuildVersion !== null) return Promise.resolve(syncBuildVersion)
    var miniTool = xhs && xhs.miniTool
    if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') {
      return Promise.resolve(null)
    }
    return miniTool.getLaunchOptions().then(function (launchOptions) {
      return readBuildVersion(launchOptions)
    }).catch(function () {
      return null
    })
  }

  function getMiniToolForClient(minimumClientVersion, methodNames) {
    return getBuildVersion().then(function (buildVersion) {
      if (!isClientVersionAtLeast(buildVersion, minimumClientVersion)) return null
      var miniTool = window.xhs && window.xhs.miniTool
      if (!miniTool) return null
      for (var i = 0; i < methodNames.length; i++) {
        if (typeof miniTool[methodNames[i]] !== 'function') return null
      }
      return miniTool
    })
  }

  function validStats(data) {
    return data && Number.isSafeInteger(data.streak) && Number.isSafeInteger(data.best)
      && data.streak >= 0 && data.best >= data.streak
  }

  // 正常业务只读写容器 Storage。版本未知、方法缺失或失败时保留内存成绩，不回退浏览器存储。
  function loadStats() {
    return getMiniToolForClient(STORAGE_MIN_CLIENT_VERSION, ['getStorage']).then(function (miniTool) {
      if (!miniTool) return stats
      return miniTool.getStorage({ key: STORAGE_KEY }).then(function (result) {
        var raw = result && result.data
        if (raw === null || raw === undefined || raw === '') return stats
        try {
          var data = typeof raw === 'string' ? JSON.parse(raw) : raw
          if (validStats(data)) stats = { streak: data.streak, best: data.best }
        } catch (error) {
          console.warn('成绩读取失败，继续使用当前内存成绩', error)
        }
        return stats
      }).catch(function (error) {
        console.warn('成绩读取失败，继续使用当前内存成绩', error)
        return stats
      })
    })
  }

  function saveStats() {
    return getMiniToolForClient(STORAGE_MIN_CLIENT_VERSION, ['setStorage']).then(function (miniTool) {
      if (!miniTool) return false
      var serialized
      try {
        serialized = JSON.stringify(stats)
      } catch (error) {
        console.warn('成绩序列化失败', error)
        return false
      }
      return miniTool.setStorage({ key: STORAGE_KEY, data: serialized }).then(function (result) {
        return !!(result && result.errMsg === 'setStorage:ok')
      }).catch(function (error) {
        console.warn('成绩保存失败', error)
        return false
      })
    })
  }

  function setKeepScreen(on) {
    getMiniToolForClient(KEEP_SCREEN_MIN_CLIENT_VERSION, ['setKeepScreenOn']).then(function (miniTool) {
      if (!miniTool) return
      return miniTool.setKeepScreenOn({ keepScreenOn: !!on })
    }).catch(function (error) {
      console.warn('屏幕常亮设置失败', error)
    })
  }

  function vibrateSpill() {
    getMiniToolForClient(VIBRATE_MIN_CLIENT_VERSION, ['vibrateShort']).then(function (miniTool) {
      if (!miniTool) return
      return miniTool.vibrateShort({ type: 'medium' })
    }).catch(function (error) {
      console.warn('振动反馈失败', error)
    })
  }

  function unlockAudio() {
    audioUnlocked = true
  }

  function playClip(audio) {
    if (!soundOn || !audioUnlocked || soundError || !audio) return
    try {
      audio.pause()
      audio.currentTime = 0
      var playing = audio.play()
      if (playing && typeof playing.catch === 'function') {
        playing.catch(function (error) {
          soundError = true
          console.warn('音效播放失败', error)
          updateUI()
        })
      }
    } catch (error) {
      soundError = true
      console.warn('音效播放失败', error)
      updateUI()
    }
  }

  function stopClips() {
    ;[dropAudio, spillAudio].forEach(function (audio) {
      try {
        audio.pause()
        audio.currentTime = 0
      } catch (error) {
        console.warn('音效停止失败', error)
      }
    })
  }

  function syncSoundButton() {
    sound.setAttribute('aria-pressed', String(soundOn && !soundError))
    sound.setAttribute('aria-label', soundError ? '音效不可用，点按重试' : (soundOn ? '关闭声音' : '开启声音'))
  }

  function updateUI() {
    var duo = game.mode === 'duo'
    var names = duo ? ['黄方', '粉方'] : ['你', 'TA']
    var who = names[game.player]
    var danger = tension(game) > 0.6
    var someoneElse = isAI(game)
    var done = finished(game)

    stage.setAttribute('data-phase', game.phase)
    stage.setAttribute('data-player', String(game.player))
    title.textContent = '谁溢出来谁' + task
    score.textContent = duo
      ? '黄方 ' + game.score[0] + ' : ' + game.score[1] + ' 粉方　·　三局两胜'
      : '连胜 ' + stats.streak + '　·　最佳 ' + stats.best
    turn.hidden = game.phase === 'result' || game.phase === 'spill'
    turn.textContent = (game.phase === 'panic' || game.phase === 'spill')
      ? '糟了！' : game.phase === 'settle' ? '稳住了！' : '轮到' + who
    tease.hidden = duo || someoneElse || game.total < 2 || game.closing || game.phase !== 'grow'
    tease.textContent = danger ? '敢再来吗？' : '手别抖呀～'
    action.disabled = !draw || menuOpen || (!(game.phase === 'result' || game.phase === 'ready')
      && (someoneElse || game.closing || game.phase === 'settle' || game.phase === 'sway'
        || game.phase === 'retract' || game.phase === 'panic' || game.phase === 'spill'
        || game.phase === 'absorb'))
    action.textContent = '点一下停水'
    tip.textContent = danger ? '水面鼓起来了，当心最后一滴' : '水滴越大，关水后越容易掉'

    if (game.phase === 'result') {
      var winner = names[1 - game.player]
      title.textContent = done ? who + '去' + task + '！' : winner + '赢了这局！'
      action.textContent = !done ? '下一局' : (game.player === 0 && !duo ? '不服，再来！' : '再来一局')
      tip.textContent = !done ? '下一局换先手' : (duo ? winner + '拿下两局！' : '最后一滴没兜住！')
      action.disabled = !draw || menuOpen
      if (demo && !game.played) {
        title.textContent = '水溢出来了！'
        tip.textContent = '点一下就能关水，来试试吧'
        action.textContent = '开始挑战'
      }
    } else if (game.phase === 'ready') {
      action.textContent = who + '开始'
      tip.textContent = '请把手机交给' + who + '，准备好再点'
      action.disabled = !draw || menuOpen
    } else if (game.phase === 'panic' || game.phase === 'spill') {
      action.textContent = game.phase === 'panic' ? '撑住…' : '溢出来了！'
      tip.textContent = '水漫过杯沿了！'
    } else if (game.phase === 'sway' || game.phase === 'retract') {
      var back = game.phase === 'retract'
      action.textContent = back ? '收回去了！' : '会掉吗？'
      turn.hidden = false
      turn.textContent = back ? '好险！' : '别掉呀…'
      tip.textContent = back ? '这滴没落下，不加水' : '已经关水，等它晃一晃'
    } else if (game.phase === 'settle' || game.closing) {
      action.textContent = game.phase === 'settle' ? '稳住了！' : '关水了…'
      tip.textContent = game.phase === 'settle' ? '准备换人' : '已经脱离的水滴收不回'
    } else if (someoneElse) {
      action.textContent = 'TA 在加水'
      tip.textContent = '猜猜 TA 什么时候关水？'
    }
    if (soundError) tip.textContent = '音效不可用，点喇叭重试'
    syncSoundButton()
  }

  function start(mode) {
    game = createGame(mode)
    game.played = true
    demo = false
    demoTime = 0
    recorded = false
    lastFrame = undefined
    updateUI()
  }

  function act() {
    if (!draw || menuOpen || document.hidden || action.disabled) return
    unlockAudio()
    if (game.phase === 'result') {
      if (finished(game)) start(game.mode)
      else nextRound(game)
      recorded = false
    } else if (game.phase === 'ready') {
      ready(game)
    } else {
      stop(game)
    }
    updateUI()
  }

  function openMenu() {
    selectedMode = game.mode
    selectedTask = task
    refreshMenu()
    menu.hidden = false
    menuOpen = true
    lastFrame = undefined
    updateUI()
  }

  function closeMenu() {
    menu.hidden = true
    menuOpen = false
    lastFrame = undefined
    updateUI()
  }

  function refreshMenu() {
    var modeButtons = menu.querySelectorAll('[data-mode]')
    for (var i = 0; i < modeButtons.length; i++) {
      modeButtons[i].setAttribute('aria-pressed', String(modeButtons[i].getAttribute('data-mode') === selectedMode))
    }
    var taskButtons = document.getElementById('tasks').querySelectorAll('button')
    for (var j = 0; j < taskButtons.length; j++) {
      taskButtons[j].setAttribute('aria-pressed', String(taskButtons[j].textContent === selectedTask))
    }
    document.getElementById('history').textContent = '当前连胜 ' + stats.streak + '　·　历史最佳 ' + stats.best
    document.getElementById('rules').textContent = selectedMode === 'duo'
      ? '轮流接水，三局两胜。黄方先手。' : '单击停水。关水后水滴还会晃一会儿，不一定马上落下。'
  }

  function frame(now) {
    requestAnimationFrame(frame)
    if (document.hidden || menuOpen) {
      lastFrame = undefined
      return
    }
    var delta = lastFrame === undefined ? 0 : Math.min(100, now - lastFrame)
    lastFrame = now
    time += delta
    var before = game.phase
    var drops = game.total
    advance(game, delta)
    if (game.total !== drops) playClip(dropAudio)
    if (before !== 'spill' && game.phase === 'spill') {
      playClip(spillAudio)
      vibrateSpill()
    }
    if (before !== game.phase) {
      if (game.phase === 'result' && !recorded) {
        recorded = true
        stats = record(game, stats)
        saveStats()
      }
      updateUI()
    }
    if (demo && !game.played && game.phase === 'result') {
      demoTime += delta
      if (demoTime >= 1800) {
        game = createGame('solo')
        demoTime = 0
        recorded = false
        updateUI()
      }
    }
    if (draw) draw(game, time)
  }

  action.addEventListener('click', function (event) {
    if (event.detail < 2) act()
  })
  canvas.addEventListener('click', function (event) {
    if (event.detail > 1) return
    unlockAudio()
    if (game.phase === 'grow' || game.phase === 'fall' || game.phase === 'absorb') act()
  })
  options.addEventListener('click', function () {
    unlockAudio()
    openMenu()
  })
  document.getElementById('close').addEventListener('click', closeMenu)
  document.getElementById('start').addEventListener('click', function () {
    unlockAudio()
    task = selectedTask
    closeMenu()
    start(selectedMode)
  })
  sound.addEventListener('click', function () {
    unlockAudio()
    soundError = false
    soundOn = !soundOn
    if (soundOn) playClip(dropAudio)
    else stopClips()
    updateUI()
  })

  var taskPicker = document.getElementById('tasks')
  TASKS.forEach(function (label) {
    var button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.addEventListener('click', function () {
      selectedTask = label
      refreshMenu()
    })
    taskPicker.appendChild(button)
  })
  var modeButtons = menu.querySelectorAll('[data-mode]')
  for (var m = 0; m < modeButtons.length; m++) {
    modeButtons[m].addEventListener('click', function (event) {
      selectedMode = event.currentTarget.getAttribute('data-mode') === 'duo' ? 'duo' : 'solo'
      refreshMenu()
    })
  }

  document.addEventListener('visibilitychange', function () {
    lastFrame = undefined
    if (document.hidden) {
      stopClips()
      setKeepScreen(false)
    } else {
      setKeepScreen(true)
    }
  })

  // 先展示静态标题，再异步读取成绩和素材。失败时保留可读界面并允许重试。
  updateUI()
  loadStats().then(function () {
    updateUI()
    return createScene(canvas)
  }).then(function (scene) {
    draw = scene
    stage.setAttribute('aria-busy', 'false')
    setKeepScreen(true)
    updateUI()
    requestAnimationFrame(frame)
  }).catch(function (error) {
    console.error('游戏初始化失败', error)
    title.textContent = '画面加载失败'
    tip.textContent = '请退出后重新打开，或点按钮重试'
    action.textContent = '重新加载'
    action.disabled = false
    action.onclick = function () { location.reload() }
  })
})()
