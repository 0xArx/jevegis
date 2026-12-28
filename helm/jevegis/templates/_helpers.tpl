{{- define "jevegis.labels" -}}
app.kubernetes.io/name: jevegis
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "jevegis.pod" -}}
serviceAccountName: {{ .Release.Name }}
automountServiceAccountToken: false
enableServiceLinks: false
securityContext:
  runAsNonRoot: true
  runAsUser: 1000
  runAsGroup: 1000
  fsGroup: 1000
  seccompProfile: {type: RuntimeDefault}
{{- end }}

{{- define "jevegis.restricted" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities:
  drop: ["ALL"]
{{- end }}

{{- define "jevegis.config" -}}
TYPESAFE_LOG_LEVEL: "off"
{{- if eq .Values.environment "dev" }}
SUPABASE_SERVER_URL: http://{{ .Release.Name }}-fixture:9401
TYPESAFE_BASE_URL: http://{{ .Release.Name }}-fixture:9401
{{- else if .Values.supabaseServerUrl }}
SUPABASE_SERVER_URL: {{ .Values.supabaseServerUrl | quote }}
{{- end }}
{{- end }}

{{- define "jevegis.image" -}}
{{ .Values.image.repository }}{{ if .Values.image.digest }}@{{ .Values.image.digest }}{{ else }}:{{ .Values.image.tag }}{{ end }}
{{- end }}
