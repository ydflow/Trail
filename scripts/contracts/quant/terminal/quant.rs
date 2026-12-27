//! Use the released handler with no network client or account credentials.
use anyhow::Result;
use serde_json::{json, Value};
use std::{
    cell::Cell,
    future::Future,
    pin::pin,
    task::{Context, Poll, Waker},
};

mod command {
    include!(env!("TRAIL_CLI_QUANT_SOURCE"));
}

enum OutputFormat {
    Json,
    Pretty,
}

thread_local! {
    static RENDERED: Cell<bool> = const { Cell::new(false) };
}

mod api {
    use super::*;
    pub async fn http_post(path: &str, body: Value, _: bool) -> Result<Value> {
        assert_eq!(path, "/v2/quant/run_script");
        assert_eq!(body["symbol"], "600519.SH");
        assert_eq!(body["script"], script());
        assert_eq!(body["inputs_json"], "[14]");
        // Echo the actual request through the output layer, not a guessed market response.
        Ok(body)
    }
}

mod output {
    use super::*;
    pub struct Instant(i64);
    impl Instant {
        pub fn unix_timestamp(&self) -> i64 {
            self.0
        }
    }
    pub fn parse_datetime_start(_: &str) -> Result<Instant> {
        Ok(Instant(1))
    }
    pub fn parse_datetime_end(_: &str) -> Result<Instant> {
        Ok(Instant(2))
    }
    pub fn print_json_value(body: &Value, _: &OutputFormat) {
        assert!(!RENDERED.replace(true));
        assert_eq!(body["exclude_chart"], true);
        assert_eq!(body["language"], 0);
        assert_eq!(body["line_type"], 1000);
    }
}

mod quant_render {
    use super::*;
    pub fn render_terminal(body: &Value) {
        assert!(!RENDERED.replace(true));
        assert_eq!(body["exclude_chart"], false);
        assert_eq!(body["language"], 1);
        assert_eq!(body["line_type"], 60);
    }
}

mod schema {
    pub type ResponseSchema = &'static [&'static str];
    pub fn object(_: &str, fields: ResponseSchema) -> ResponseSchema {
        fields
    }
}

fn script() -> &'static str {
    let doc = include_str!("../../../../skills/longbridge-quant/references/quant-cli.md");
    doc.split_once("\x60\x60\x60nv").unwrap().1.split_once("\x60\x60\x60").unwrap().0.trim()
}

fn run(period: &str, input: Value, language: &str, format: OutputFormat) -> Result<()> {
    RENDERED.set(false);
    let task = command::cmd_run_script(
        "600519.SH".into(),
        period,
        "2025-01-01",
        "2026-01-31",
        Some(script().into()),
        Some(input.to_string()),
        language,
        &format,
        false,
    );
    match pin!(task).poll(&mut Context::from_waker(Waker::noop())) {
        Poll::Ready(result) => {
            assert_eq!(result.is_ok(), RENDERED.get());
            result
        }
        Poll::Pending => panic!("the local stub must return immediately"),
    }
}

#[test]
fn json_excludes_chart_but_pretty_requests_it() {
    run("day", json!([14]), "navi", OutputFormat::Json).unwrap();
    run("60m", json!([14]), "pine", OutputFormat::Pretty).unwrap();
    let fields = command::schema_for_path(&["quant".into(), "run".into()]).unwrap();
    assert!(fields.contains(&"series"));
    assert!(!fields.contains(&"report_json"));
}

#[test]
fn bad_periods_and_non_arrays_fail_before_post() {
    for bad in ["daily", "2h"] {
        assert!(run(bad, json!([14]), "navi", OutputFormat::Json).is_err());
    }
    assert!(run("day", json!({"length": 14}), "navi", OutputFormat::Json).is_err());
}
