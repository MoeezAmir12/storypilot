' StoryPilot, Windows only and optional: the Dismiss button on a notification opens storypilot://dismiss?keys=SHOP-1,SHOP-2.
' With config windows.dismissButton true, the dashboard registers that link for this Windows user, and Windows sends it here:
'   wscript //nologo //B toast-action.vbs <port> "<link>"
' All this does is post the story keys to the dashboard on 127.0.0.1, which stops those stories' reminders. Any other link
' is ignored. To remove it: reg delete HKCU\Software\Classes\storypilot /f
Option Explicit
Dim port, link, re, matches, m, keys, http

If WScript.Arguments.Count < 2 Then WScript.Quit 1
port = WScript.Arguments(0)
link = WScript.Arguments(1)

Set re = New RegExp
re.Pattern = "^\d{2,5}$"
If Not re.Test(port) Then WScript.Quit 1
re.IgnoreCase = True
re.Pattern = "^storypilot:/*dismiss\b"
If Not re.Test(link) Then WScript.Quit 1

re.Global = True
re.Pattern = "\b[A-Z][A-Z0-9_]{0,19}-\d{1,7}\b"
Set matches = re.Execute(link)
If matches.Count = 0 Or matches.Count > 20 Then WScript.Quit 1
keys = ""
For Each m In matches
  If keys <> "" Then keys = keys & ","
  keys = keys & """" & UCase(m.Value) & """"
Next

On Error Resume Next
Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
http.setTimeouts 2000, 2000, 5000, 5000
http.open "POST", "http://127.0.0.1:" & port & "/api/reminders/dismiss", False
http.setRequestHeader "Content-Type", "application/json"
http.send "{""keys"":[" & keys & "]}"
