// Copyright 2026, 123dx-svg. MIT License.

#include "Misc/AutomationTest.h"
#include "Misc/EngineVersion.h"
#include "ToolRegistry/SmithUEToolRegistry.h"
#include "Dom/JsonObject.h"

#if WITH_DEV_AUTOMATION_TESTS

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
    FSmithUECompatibilityTest,
    "SmithUE.Compatibility.EngineAndTools",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FSmithUECompatibilityTest::RunTest(const FString& Parameters)
{
    FSmithUEToolRegistry& Registry = FSmithUEToolRegistry::Get();
    const FEngineVersion& Engine = FEngineVersion::Current();
    const FString Expected = FString::Printf(TEXT("%d.%d"), Engine.GetMajor(), Engine.GetMinor());
    const auto Response = Registry.DispatchCommand(TEXT("get_protocol_info"), MakeShared<FJsonObject>());
    const TSharedPtr<FJsonObject>* Data = nullptr;
    FString Reported;
    if (!Response.IsValid() || !Response->TryGetObjectField(TEXT("data"), Data)
        || !(*Data)->TryGetStringField(TEXT("ue_version"), Reported))
    {
        AddError(TEXT("Missing get_protocol_info.data.ue_version"));
        return false;
    }
    TestEqual(TEXT("Protocol reports the running engine"), Reported, Expected);

    for (const TCHAR* Name : { TEXT("bp_describe_components"), TEXT("scan_assets"),
        TEXT("bp_bind_anim_property"), TEXT("auto_layout_graph"), TEXT("read_widget_blueprint") })
    {
        TestNotNull(Name, Registry.Find(Name));
    }
    const bool bModern = Engine.GetMajor() == 5 && Engine.GetMinor() >= 8;
    for (const TCHAR* Name : { TEXT("create_pcg_graph"), TEXT("create_blackboard"),
        TEXT("insights_trace_status"), TEXT("read_mesh_info"), TEXT("bind_widget_event"),
        TEXT("bp_add_event_dispatcher"), TEXT("bp_remove_event_dispatcher") })
    {
        TestEqual(Name, Registry.Find(Name) != nullptr, bModern);
    }
    return true;
}

#endif
