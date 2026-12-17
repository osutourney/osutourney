import {
  Button,
  Input,
  Panel,
  Tabs,
  TabsList,
  TabsTrigger,
  Text,
} from "@osutourney/ui"
import { IconPlus, IconRefresh, IconSend } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { IrcStoreState } from "../../lib/irc-bridge"

type IrcPanelProps = {
  t: (key: RefereeMessageKey) => string
  irc: IrcStoreState
  defaultChannel: string
  extraChannels?: string[]
  onSendMessage: (channel: string, text: string) => Promise<void>
  onJoinChannel?: (channel: string) => Promise<void>
}

export function IrcPanel({
  t,
  irc,
  defaultChannel,
  extraChannels = [],
  onSendMessage,
  onJoinChannel,
}: IrcPanelProps) {
  const [selectedChannel, setSelectedChannel] = useState(defaultChannel)
  const [draftMsg, setDraftMsg] = useState("")
  const [joinInput, setJoinInput] = useState("")
  const [showJoinInput, setShowJoinInput] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setSelectedChannel(defaultChannel)
  }, [defaultChannel])

  const knownChannels = Array.from(
    new Set([
      defaultChannel,
      "BanchoBot",
      ...extraChannels,
      ...Object.values(irc.channels).map((c) => c.channel),
    ]),
  ).filter(Boolean)

  const channelState = irc.channels[selectedChannel.toLowerCase()]
  const messages = channelState?.messages ?? []

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [messages.length, selectedChannel])

  async function handleSend() {
    const text = draftMsg.trim()
    if (!text || !selectedChannel) return
    setDraftMsg("")
    await onSendMessage(selectedChannel, text)
  }

  async function handleJoin() {
    const target = joinInput.trim()
    if (!target) return
    setJoinInput("")
    setShowJoinInput(false)
    setSelectedChannel(target)
    if (target.startsWith("#") && onJoinChannel) {
      await onJoinChannel(target)
    }
  }

  return (
    <Panel className="ref-irc-panel" flush>
      <div className="ref-irc-tabs">
        <Tabs
          value={selectedChannel}
          onValueChange={(value) => {
            if (typeof value === "string" && value) setSelectedChannel(value)
          }}
        >
          <TabsList full className="ref-irc-tabs__list">
            {knownChannels.map((ch) => (
              <TabsTrigger key={ch} value={ch}>
                {ch}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Button
          size="sm"
          variant="ghost"
          title="Join channel / PM"
          onClick={() => setShowJoinInput((prev) => !prev)}
        >
          <IconPlus size={15} />
        </Button>
      </div>

      {showJoinInput ? (
        <div className="ref-irc-tabs__join">
          <Input
            placeholder="#mp_... o nick"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleJoin()
            }}
          />
        </div>
      ) : null}

      <div className="ref-chat">
        <div className="ref-chat__log" ref={logRef}>
          {messages.length === 0 ? (
            <Text muted style={{ padding: "0.5rem" }}>
              {selectedChannel}
            </Text>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className="ref-chat__line">
                <span className="ref-chat__time">[{msg.timestamp}]</span>
                <span
                  className={
                    msg.isBancho
                      ? "ref-chat__sender ref-chat__sender--bancho"
                      : "ref-chat__sender"
                  }
                >
                  {msg.sender}
                </span>
                <span className="ref-chat__text">{msg.text}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="ref-chat__input-row">
        <Input
          placeholder={t("ircSendPlaceholder")}
          value={draftMsg}
          onChange={(e) => setDraftMsg(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleSend()
          }}
        />
        <Button size="sm" onClick={() => void handleSend()}>
          <IconSend size={15} />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          title={`${t("btnSettings")} (!mp settings)`}
          onClick={() => void onSendMessage(selectedChannel, "!mp settings")}
        >
          <IconRefresh size={15} />
        </Button>
      </div>
    </Panel>
  )
}
